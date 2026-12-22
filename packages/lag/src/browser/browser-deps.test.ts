import { describe, it, expect, vi, afterEach } from "vitest";
import { createBrowserDeps, type BrowserGlobals } from "./browser-deps.js";
import { setupAllMonitors } from "../setup-all-monitors.js";
import { createRecordingMeter } from "../test-utils.js";
import { createFakeEventTarget, createFakePerformanceObserver } from "../vitals/test-fakes.js";
import type { WorkerLike } from "../WorkerLagMonitor.js";
import { MemoryStorage } from "../test-peers.js";
import { createNoopSpanSink } from "../spans.js";
import { getPageLifecycle, resetSharedPageLifecycle } from "page-lifecycle-tracker";

/** Browser globals whose functions throw without their `this` value, as some browser functions do. */
function createGlobals(extra : Record<string, unknown> = {}) {
    const windowTarget = createFakeEventTarget();
    const document = Object.assign(createFakeEventTarget(), { visibilityState : "visible", hasFocus : () => true });
    const strict = <T>(owner : () => object, fn : (...args : never[]) => T) => function (this : unknown, ...args : never[]) {
        if (this !== owner()) throw new TypeError("Illegal invocation");
        return fn(...args);
    };
    const performance : { timeOrigin : number; now() : number; getEntriesByType() : [] } = {
        timeOrigin : 1_700_000_000_000,
        now : strict(() => performance, () => Date.now()),
        getEntriesByType : () => [],
    };
    const globals : BrowserGlobals & Record<string, unknown> = {
        addEventListener : windowTarget.addEventListener,
        removeEventListener : windowTarget.removeEventListener,
        document,
        performance,
        setTimeout : (handler, timeout) => setTimeout(handler, timeout) as unknown as number,
        clearTimeout : (handle) => clearTimeout(handle),
        setInterval : (handler, timeout) => setInterval(handler, timeout) as unknown as number,
        clearInterval : (handle) => clearInterval(handle),
        requestAnimationFrame : strict(() => globals, (() => 1) as (...args : never[]) => number),
        cancelAnimationFrame : strict(() => globals, () => undefined),
        queueMicrotask : strict(() => globals, ((cb : () => void) => queueMicrotask(cb)) as (...args : never[]) => void),
        PerformanceObserver : createFakePerformanceObserver(["event", "paint"]).PerformanceObserver,
        ...extra,
    };
    return globals;
}

const options = () => ({ logger : { log : vi.fn() }, meter : createRecordingMeter().meter });

describe("createBrowserDeps", () => {
    afterEach(() => vi.useRealTimers());

    it("binds each browser function to its object", () => {
        const deps = createBrowserDeps(createGlobals(), options());

        expect(() => deps.clock.now()).not.toThrow();
        expect(() => deps.requestAnimationFrame!(() => {})).not.toThrow();
        expect(() => deps.queueMicrotask?.(() => {})).not.toThrow();
    });

    it("leaves out the deps of an API that the browser does not have", () => {
        // A browser without requestIdleCallback, ReportingObserver and PressureObserver (Safari has a
        // ReportingObserver from 16.4, but without the intervention and deprecation reports)
        const deps = createBrowserDeps(createGlobals(), options());

        expect(deps.requestIdleCallback).toBeUndefined();
        expect(deps.cancelIdleCallback).toBeUndefined();
        expect(deps.ReportingObserver).toBeUndefined();
        expect(deps.PressureObserver).toBeUndefined();
        expect(deps.memorySource).toBeUndefined();
        // MessageChannel is missing, so the scheduling monitor cannot use queueMicrotask alone
        expect(deps.queueMicrotask).toBeUndefined();
    });

    it("uses shared memory only in a cross-origin-isolated page, and only if the option permits it", () => {
        const isolated = createGlobals({ SharedArrayBuffer, crossOriginIsolated : true });
        expect(createBrowserDeps(isolated, options()).SharedArrayBuffer).toBe(SharedArrayBuffer);
        expect(createBrowserDeps(isolated, { ...options(), sharedMemory : false }).SharedArrayBuffer).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ SharedArrayBuffer, crossOriginIsolated : false }), options()).SharedArrayBuffer).toBeUndefined();
    });

    it("finds the legacy and the standard memory APIs", async () => {
        const globals = createGlobals();
        const memory = { usedJSHeapSize : 1, totalJSHeapSize : 2, jsHeapSizeLimit : 3 };
        const result = { bytes : 42, breakdown : [] };
        Object.assign(globals.performance, {
            memory,
            measureUserAgentSpecificMemory() {
                if (this !== globals.performance) throw new TypeError("Illegal invocation");
                return Promise.resolve(result);
            },
        });
        const deps = createBrowserDeps(globals, options());

        expect(deps.memorySource!.readLegacy!()).toBe(memory);
        await expect(deps.memorySource!.measureModern!()).resolves.toBe(result);
    });

    it("observes the cpu pressure source by default", () => {
        class PressureObserver {}
        expect(createBrowserDeps(createGlobals({ PressureObserver }), options()).pressureSources).toEqual(["cpu"]);
        expect(createBrowserDeps(createGlobals({ PressureObserver }), { ...options(), pressureSources : ["thermals"] }).pressureSources).toEqual(["thermals"]);
    });

    it("passes the options through", () => {
        const worker : WorkerLike = { postMessage : vi.fn(), addEventListener : vi.fn(), removeEventListener : vi.fn() };
        const events = { emit : vi.fn() };
        const spans = createNoopSpanSink();
        const pageContext = () => ({ "session.id" : "session-a" });
        const deps = createBrowserDeps(createGlobals(), {
            ...options(),
            events,
            spans,
            worker,
            workerHeartbeatIntervalMs : 100,
            workerHangReport : { url : "https://otel.example/v1/logs" },
            memoryIntervalMs : 5_000,
            softNavigations : true,
            pageContext,
        });

        expect(deps).toMatchObject({
            events,
            spans,
            worker,
            workerHeartbeatIntervalMs : 100,
            workerHangReport : { url : "https://otel.example/v1/logs" },
            memoryIntervalMs : 5_000,
            softNavigations : true,
            pageContext,
        });
    });

    it("leaves out the options that the caller did not give, thus they do not replace other values in a spread", () => {
        const deps = { softNavigations : true, memoryIntervalMs : 30_000, workerHeartbeatIntervalMs : 500, ...createBrowserDeps(createGlobals(), options()) };

        expect(deps).toMatchObject({ softNavigations : true, memoryIntervalMs : 30_000, workerHeartbeatIntervalMs : 500 });
    });

    it("observes the changes of the document for DriftLag, with MutationObserver, if the option permits it", () => {
        const observed : unknown[] = [];
        class MutationObserver {
            observe(target : unknown) {
                observed.push(target);
            }
            disconnect() {}
        }
        const root = {};
        const document = Object.assign(createFakeEventTarget(), { visibilityState : "visible", hasFocus : () => true, documentElement : root });
        const deps = createBrowserDeps(createGlobals({ MutationObserver, document }), options());
        deps.pageChanges?.observe(() => {});
        expect(observed).toEqual([root]);
        expect(deps.pageChanges?.animating()).toBe(false);

        expect(createBrowserDeps(createGlobals({ MutationObserver, document }), { ...options(), pageChanges : false }).pageChanges).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ document }), options()).pageChanges).toBeUndefined();
        // A document with no documentElement has no tree to observe
        expect(createBrowserDeps(createGlobals({ MutationObserver }), options()).pageChanges).toBeUndefined();
    });

    it("uses IndexedDB for the hang journal only with a worker or the peer hang watch, and only if the option permits it", () => {
        const worker : WorkerLike = { postMessage : vi.fn(), addEventListener : vi.fn(), removeEventListener : vi.fn() };
        const indexedDB = { open : vi.fn() };
        const globals = createGlobals({ indexedDB });

        expect(createBrowserDeps(globals, { ...options(), worker }).hangJournal).toBeDefined();
        expect(createBrowserDeps(globals, options()).hangJournal).toBeUndefined();
        expect(createBrowserDeps(globals, { ...options(), worker, hangJournal : false }).hangJournal).toBeUndefined();
        expect(createBrowserDeps(createGlobals(), { ...options(), worker }).hangJournal).toBeUndefined();

        // Without a worker, the peer hang watch takes the record of a hung page from the journal
        const peerGlobals = createGlobals({
            indexedDB,
            BroadcastChannel : class { onmessage = null; postMessage() : void {} close() : void {} },
            navigator : { locks : { request : vi.fn() } },
        });
        expect(createBrowserDeps(peerGlobals, options()).hangJournal).toBeDefined();
        expect(createBrowserDeps(peerGlobals, { ...options(), peerHangWatch : false }).hangJournal).toBeUndefined();
        expect(createBrowserDeps(peerGlobals, { ...options(), hangJournal : false }).hangJournal).toBeUndefined();
        // The database opens only at the first operation
        expect(indexedDB.open).not.toHaveBeenCalled();
    });

    it("marks the reports of the peer hang watch in localStorage, with the conditions of the hang journal", () => {
        const worker : WorkerLike = { postMessage : vi.fn(), addEventListener : vi.fn(), removeEventListener : vi.fn() };
        const localStorage = new MemoryStorage();

        const marks = createBrowserDeps(createGlobals({ localStorage }), { ...options(), worker }).hangReportMarks;
        marks!.add("page", 5);
        expect(localStorage.getItem("lag-hang-reported:page")).toBe("5");

        expect(createBrowserDeps(createGlobals({ localStorage }), options()).hangReportMarks).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ localStorage }), { ...options(), worker, hangJournal : false }).hangReportMarks).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ localStorage : {} }), { ...options(), worker }).hangReportMarks).toBeUndefined();
        // The storage needs both getItem and setItem
        expect(createBrowserDeps(createGlobals({ localStorage : { getItem : () => null } }), { ...options(), worker }).hangReportMarks).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ localStorage : { setItem : () => {} } }), { ...options(), worker }).hangReportMarks).toBeUndefined();
        expect(createBrowserDeps(createGlobals(), { ...options(), worker }).hangReportMarks).toBeUndefined();
        // In a sandboxed frame, the read of localStorage throws
        const blocked = createGlobals();
        Object.defineProperty(blocked, "localStorage", { get : () => { throw new Error("SecurityError"); } });
        expect(createBrowserDeps(blocked, { ...options(), worker }).hangReportMarks).toBeUndefined();
    });

    it("uses BroadcastChannel and the Web Locks API for the peer hang watch, if the option permits it", async () => {
        class BroadcastChannel {
            onmessage = null;
            postMessage() : void {}
            close() : void {}
        }
        const request = vi.fn(function (this : unknown) {
            if (this !== locks) throw new TypeError("Illegal invocation");
            return Promise.resolve();
        });
        const locks = { request };
        const navigator = { locks };

        const deps = createBrowserDeps(createGlobals({ BroadcastChannel, navigator }), options());
        expect(deps.BroadcastChannel).toBe(BroadcastChannel);
        await deps.locks!.request("name", {}, () => {});
        expect(request).toHaveBeenCalledWith("name", {}, expect.any(Function));
        // AbortController cancels the waiting lock requests of the watch
        expect(deps.AbortController).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ BroadcastChannel, navigator, AbortController }), options()).AbortController).toBe(AbortController);
        expect(createBrowserDeps(createGlobals({ navigator, AbortController }), options()).AbortController).toBeUndefined();

        expect(createBrowserDeps(createGlobals({ BroadcastChannel, navigator }), { ...options(), peerHangWatch : false }).locks).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ navigator }), options()).locks).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ BroadcastChannel }), options()).locks).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ BroadcastChannel, navigator : {} }), options()).BroadcastChannel).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ BroadcastChannel, navigator : { locks : {} } }), options()).BroadcastChannel).toBeUndefined();
    });

    it("uses the crash-report context of the browser where it exists", () => {
        const crashReport = { initialize : vi.fn(), set : vi.fn(), delete : vi.fn() };
        expect(createBrowserDeps(createGlobals({ crashReport }), options()).crashReport).toBe(crashReport);
        expect(createBrowserDeps(createGlobals({ crashReport }), { ...options(), crashReportContext : false }).crashReport).toBeUndefined();
        expect(createBrowserDeps(createGlobals(), options()).crashReport).toBeUndefined();
    });

    it("gives setupAllMonitors the monitors that the browser can support", () => {
        vi.useFakeTimers();
        const handles = setupAllMonitors(createBrowserDeps(createGlobals(), options()));
        const names = handles.registry.getAll().map(h => h.name);

        expect(names).toContain("page-view-vitals");
        expect(names).toContain("frame-timing");
        expect(names).not.toContain("idle-availability");
        expect(names).not.toContain("scheduling-fairness");
        handles.stop();
        expect(vi.getTimerCount()).toBe(0);
    });

    it("adapts the timer functions of the browser: each one passes the callback and the delay, and gives the handle of the browser", () => {
        const calls : unknown[] = [];
        const handler = () => {};
        const deps = createBrowserDeps(createGlobals({
            setTimeout : (callback : () => void, timeout : number) => { calls.push(["setTimeout", callback === handler, timeout]); return 11; },
            clearTimeout : (handle : number) => { calls.push(["clearTimeout", handle]); },
            setInterval : (callback : () => void, timeout : number) => { calls.push(["setInterval", callback === handler, timeout]); return 12; },
            clearInterval : (handle : number) => { calls.push(["clearInterval", handle]); },
        }), options());

        expect(deps.setTimeoutFn(handler, 5)).toBe(11);
        deps.clearTimeoutFn(11);
        expect(deps.setIntervalFn(handler, 1_000)).toBe(12);
        deps.clearIntervalFn(12);

        expect(calls).toEqual([["setTimeout", true, 5], ["clearTimeout", 11], ["setInterval", true, 1_000], ["clearInterval", 12]]);
    });

    it("leaves out PerformanceObserver when the browser does not have it", () => {
        expect(createBrowserDeps(createGlobals({ PerformanceObserver : undefined }), options()).PerformanceObserver).toBeUndefined();
    });

    it("reads the wall clock from Date.now()", () => {
        vi.useFakeTimers();
        vi.setSystemTime(1_700_000_123_456);

        expect(createBrowserDeps(createGlobals(), options()).wallClock!.now()).toBe(1_700_000_123_456);
    });

    it("gives requestIdleCallback and cancelIdleCallback, bound to the window, only when the browser has both", () => {
        const globals = createGlobals();
        Object.assign(globals, {
            requestIdleCallback(this : unknown) {
                if (this !== globals) throw new TypeError("Illegal invocation");
                return 7;
            },
            cancelIdleCallback(this : unknown) {
                if (this !== globals) throw new TypeError("Illegal invocation");
            },
        });
        const deps = createBrowserDeps(globals, options());

        expect(deps.requestIdleCallback!(() => {})).toBe(7);
        expect(() => deps.cancelIdleCallback!(7)).not.toThrow();
        expect(createBrowserDeps(createGlobals({ requestIdleCallback : () => 7 }), options()).requestIdleCallback).toBeUndefined();
        expect(createBrowserDeps(createGlobals({ cancelIdleCallback : () => {} }), options()).cancelIdleCallback).toBeUndefined();
    });

    it("gives MessageChannel with queueMicrotask, and leaves out an API that is not a function", () => {
        class FakeChannel {}
        const deps = createBrowserDeps(createGlobals({ MessageChannel : FakeChannel }), options());

        expect(deps.MessageChannel).toBe(FakeChannel);
        expect(() => deps.queueMicrotask!(() => {})).not.toThrow();
        expect(createBrowserDeps(createGlobals({ MessageChannel : {} }), options()).MessageChannel).toBeUndefined();
    });

    it("leaves out requestAnimationFrame when the browser has no cancelAnimationFrame", () => {
        const deps = createBrowserDeps(createGlobals({ cancelAnimationFrame : undefined }), options());

        expect(deps.requestAnimationFrame).toBeUndefined();
        expect(deps.cancelAnimationFrame).toBeUndefined();
    });

    it("finds one memory API without the other, and leaves out a memory object that is null", () => {
        const legacy = createGlobals();
        const memory = { usedJSHeapSize : 1, totalJSHeapSize : 2, jsHeapSizeLimit : 3 };
        Object.assign(legacy.performance, { memory });
        const modern = createGlobals();
        Object.assign(modern.performance, { measureUserAgentSpecificMemory : () => Promise.resolve({ bytes : 42, breakdown : [] }) });
        const withNull = createGlobals();
        Object.assign(withNull.performance, { memory : null });

        expect(createBrowserDeps(legacy, options()).memorySource!.readLegacy!()).toBe(memory);
        // No key for the missing API (exactOptionalPropertyTypes)
        expect(createBrowserDeps(legacy, options()).memorySource).toStrictEqual({ readLegacy : expect.any(Function) });
        expect(createBrowserDeps(modern, options()).memorySource).toStrictEqual({ measureModern : expect.any(Function) });
        expect(createBrowserDeps(withNull, options()).memorySource).toBeUndefined();
    });

    it("uses a crash-report object only when it has a set() function", () => {
        expect(createBrowserDeps(createGlobals({ crashReport : { initialize : vi.fn() } }), options()).crashReport).toBeUndefined();
    });

    it("gives FinalizationRegistry and ReportingObserver when the browser has them", () => {
        class FakeRegistry {}
        class FakeReportingObserver {}
        const deps = createBrowserDeps(createGlobals({ FinalizationRegistry : FakeRegistry, ReportingObserver : FakeReportingObserver }), options());

        expect(deps.FinalizationRegistry).toBe(FakeRegistry);
        expect(deps.ReportingObserver).toBe(FakeReportingObserver);
    });

    describe("the frame viewport", () => {
        /** A fake `IntersectionObserver` that keeps its instances. */
        function createObserverFake() {
            const instances : Array<{ callback : (entries : Array<{ isIntersecting : boolean }>) => void; targets : unknown[] }> = [];
            class FakeIntersectionObserver {
                readonly callback : (entries : Array<{ isIntersecting : boolean }>) => void;
                readonly targets : unknown[] = [];
                constructor(callback : (entries : Array<{ isIntersecting : boolean }>) => void) {
                    this.callback = callback; instances.push(this); }
                observe(target : unknown) { this.targets.push(target); }
                disconnect() {}
            }
            return { IntersectionObserver : FakeIntersectionObserver, instances };
        }

        it("gives the frame viewport of the documentElement to a document in a frame", () => {
            const fake = createObserverFake();
            const globals = createGlobals({ IntersectionObserver : fake.IntersectionObserver, top : {} });
            const documentElement = {};
            Object.assign(globals.document, { documentElement });
            const deps = createBrowserDeps(globals, options());

            expect(deps.frameViewport).toBeDefined();
            const listener = vi.fn();
            deps.frameViewport!.subscribe(listener);
            expect(fake.instances[0]!.targets).toEqual([documentElement]);
            fake.instances[0]!.callback([{ isIntersecting : false }]);
            expect(listener).toHaveBeenCalledWith(false);
        });

        it("gives no frame viewport to a top-level page, without IntersectionObserver, or when the read of top throws", () => {
            const fake = createObserverFake();
            const topLevel = createGlobals({ IntersectionObserver : fake.IntersectionObserver });
            Object.assign(topLevel, { top : topLevel, documentElement : {} });
            Object.assign(topLevel.document, { documentElement : {} });
            expect(createBrowserDeps(topLevel, options()).frameViewport).toBeUndefined();

            const withoutObserver = createGlobals({ top : {} });
            Object.assign(withoutObserver.document, { documentElement : {} });
            expect(createBrowserDeps(withoutObserver, options()).frameViewport).toBeUndefined();

            const throwing = createGlobals({ IntersectionObserver : fake.IntersectionObserver });
            Object.defineProperty(throwing, "top", { get : () => { throw new Error("blocked"); } });
            Object.assign(throwing.document, { documentElement : {} });
            expect(createBrowserDeps(throwing, options()).frameViewport).toBeUndefined();
        });

        it("gives no frame viewport without a top (undefined, or null in a detached frame) or without a documentElement", () => {
            const fake = createObserverFake();
            for (const top of [undefined, null]) {
                const globals = createGlobals({ IntersectionObserver : fake.IntersectionObserver, top });
                Object.assign(globals.document, { documentElement : {} });
                expect(createBrowserDeps(globals, options()).frameViewport).toBeUndefined();
            }
            for (const documentElement of [undefined, null]) {
                const globals = createGlobals({ IntersectionObserver : fake.IntersectionObserver, top : {} });
                Object.assign(globals.document, { documentElement });
                expect(createBrowserDeps(globals, options()).frameViewport).toBeUndefined();
            }
        });

        it("gives the frame viewport also without animation frames, because DriftLag pauses with it", () => {
            const fake = createObserverFake();
            const globals = createGlobals({ IntersectionObserver : fake.IntersectionObserver, top : {}, requestAnimationFrame : undefined, cancelAnimationFrame : undefined });
            Object.assign(globals.document, { documentElement : {} });
            const monitors = setupAllMonitors(createBrowserDeps(globals, options()));

            expect(monitors.frameMonitor).toBeUndefined();
            expect(fake.instances.filter(instance => instance.targets.length > 0)).toHaveLength(1);
            monitors.stop();
        });

        it("pauses the frame-timing monitor of setupAllMonitors while the frame is off-screen", () => {
            const fake = createObserverFake();
            const cancelAnimationFrame = vi.fn();
            const globals = createGlobals({ IntersectionObserver : fake.IntersectionObserver, top : {}, cancelAnimationFrame });
            Object.assign(globals.document, { documentElement : {} });
            const monitors = setupAllMonitors(createBrowserDeps(globals, options()));

            expect(monitors.frameMonitor).toBeDefined();
            const observer = fake.instances.find(instance => instance.targets.length > 0)!;
            observer.callback([{ isIntersecting : false }]);
            expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
            monitors.stop();
        });
    });
});

describe("createBrowserDeps and the shared lifecycle tracker", () => {
    afterEach(() => {
        resetSharedPageLifecycle();
        vi.unstubAllGlobals();
    });

    /** The global object as a page: Node has no document and no listeners on the global object. */
    function stubPage() {
        vi.stubGlobal("document", Object.assign(createFakeEventTarget(), { visibilityState : "visible", hasFocus : () => true }));
        vi.stubGlobal("addEventListener", vi.fn());
        vi.stubGlobal("removeEventListener", vi.fn());
    }

    it("gives the shared tracker of the page when the globals are the global object", () => {
        stubPage();
        const deps = createBrowserDeps(globalThis as unknown as BrowserGlobals, options());
        expect(deps.lifecycleTracker).toBeDefined();
        expect(deps.lifecycleTracker).toBe(getPageLifecycle());
    });

    it("makes the shared tracker with the clock of the page and the logger of the options", () => {
        stubPage();
        vi.stubGlobal("performance", { timeOrigin : 1_700_000_000_000, now : () => 4_200 });
        const opts = options();
        const tracker = createBrowserDeps(globalThis as unknown as BrowserGlobals, opts).lifecycleTracker!;
        const transitions : unknown[] = [];
        tracker.subscribe((transition) => {
            transitions.push(transition);
            throw new Error("subscriber failed");
        });

        (globalThis.document as unknown as { visibilityState : string }).visibilityState = "hidden";
        tracker.handle({ type : "visibilitychange" });

        expect(transitions).toEqual([expect.objectContaining({ to : "hidden", timestamp : 4_200 })]);
        expect(opts.logger.log).toHaveBeenCalledWith("error", "Error in a lifecycle subscriber.", expect.objectContaining({ phase : "observe" }));
    });

    it("gives no shared tracker with sharedLifecycle: false, or for other globals (as in a test)", () => {
        stubPage();
        expect(createBrowserDeps(globalThis as unknown as BrowserGlobals, { ...options(), sharedLifecycle : false }).lifecycleTracker).toBeUndefined();
        expect(createBrowserDeps(createGlobals(), options()).lifecycleTracker).toBeUndefined();
    });
});

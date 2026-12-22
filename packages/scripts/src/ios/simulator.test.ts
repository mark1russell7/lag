import { describe, expect, it } from "vitest";
import { bootNewestIphone, FIRST_LAUNCH_MS, newestIphone, SAFARI, type BootHost } from "./simulator.js";

const listing = (devices : Record<string, { name : string; udid : string }[]>) : string => JSON.stringify({ devices });

const LISTING = listing({
    "com.apple.CoreSimulator.SimRuntime.iOS-26-1" : [
        { name : "iPhone 17", udid : "NEW-17" },
        { name : "iPhone 17 Pro", udid : "NEW-17-PRO" },
        { name : "iPad Pro", udid : "NEW-IPAD" },
    ],
    "com.apple.CoreSimulator.SimRuntime.iOS-18-5" : [{ name : "iPhone 99", udid : "OLD-99" }],
    "com.apple.CoreSimulator.SimRuntime.watchOS-26-1" : [{ name : "iPhone of a watch", udid : "WATCH" }],
});

/** This function gives a runner that records each operation. The commands of `fail` throw. */
function fakeHost(fail : string[] = []) : { host : BootHost; events : string[] } {
    const events : string[] = [];
    return {
        events,
        host : {
            xcrun : (...args) => {
                events.push(args.join(" "));
                if (fail.includes(args[1] ?? "")) throw new Error(`${args[1]} failed`);
                return args.includes("available") ? LISTING : "";
            },
            wait : async (ms) => { events.push(`wait ${ms}`); },
            print : (line) => { if (line.startsWith("::")) events.push(line); },
            setVariable : (name, value) => { events.push(`${name}=${value}`); },
        },
    };
}

describe("newestIphone", () => {
    it("takes the last iPhone of the newest iOS runtime, not an iPad and not another system", () => {
        expect(newestIphone(LISTING)).toBe("NEW-17-PRO");
    });

    it("does not depend on the order of the list", () => {
        const { devices } = JSON.parse(LISTING) as { devices : Record<string, { name : string; udid : string }[]> };
        const turned = Object.fromEntries(Object.entries(devices).reverse().map(([runtime, items]) => [runtime, [...items].reverse()]));
        expect(newestIphone(listing(turned))).toBe("NEW-17-PRO");
    });

    it("tells that there is no iPhone", () => {
        expect(() => newestIphone(listing({ "com.apple.CoreSimulator.SimRuntime.iOS-26-1" : [] }))).toThrow("no available iPhone simulator");
    });
});

describe("bootNewestIphone", () => {
    it("boots the simulator, opens Safari one time, and gives the UDID to the next steps", async () => {
        const { host, events } = fakeHost();
        await expect(bootNewestIphone(host)).resolves.toBe("NEW-17-PRO");
        expect(events).toEqual([
            "simctl list devices available -j",
            "simctl boot NEW-17-PRO",
            "simctl bootstatus NEW-17-PRO -b",
            "simctl list devices booted",
            `simctl launch NEW-17-PRO ${SAFARI}`,
            `wait ${FIRST_LAUNCH_MS}`,
            `simctl terminate NEW-17-PRO ${SAFARI}`,
            "LAG_IOS_UDID=NEW-17-PRO",
        ]);
    });

    it("continues when Safari does not open, with a warning", async () => {
        const { host, events } = fakeHost(["launch", "terminate"]);
        await bootNewestIphone(host);
        expect(events.filter(event => event.startsWith("::warning"))).toHaveLength(2);
        expect(events.at(-1)).toBe("LAG_IOS_UDID=NEW-17-PRO");
    });

    it("stops when the simulator does not boot, and gives no UDID", async () => {
        const { host, events } = fakeHost(["boot"]);
        await expect(bootNewestIphone(host)).rejects.toThrow("boot failed");
        expect(events.some(event => event.startsWith("LAG_IOS_UDID"))).toBe(false);
    });
});

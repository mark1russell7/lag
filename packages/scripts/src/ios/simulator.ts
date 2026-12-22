/** The bundle id of Safari in the iOS Simulator. */
export const SAFARI = "com.apple.mobilesafari";

/** One device in the output of `xcrun simctl list devices available -j`. */
type Device = { name : string; udid : string };

/** The order of two texts by code unit, which does not depend on the locale of the runner. */
const byCode = (a : string, b : string) : number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * This function gives the UDID of the newest iPhone simulator. `listing` is
 * the output of `xcrun simctl list devices available -j`. The newest iPhone
 * is the last one in the order of the runtime, the name and the UDID.
 */
export function newestIphone(listing : string) : string {
    const { devices } = JSON.parse(listing) as { devices : Record<string, Device[]> };
    const phones = Object.entries(devices)
        .filter(([runtime]) => runtime.includes("iOS"))
        .flatMap(([runtime, items]) => items.filter(({ name }) => name.startsWith("iPhone")).map(({ name, udid }) => ({ runtime, name, udid })))
        .sort((a, b) => byCode(a.runtime, b.runtime) || byCode(a.name, b.name) || byCode(a.udid, b.udid));
    const newest = phones.at(-1);
    if (!newest) throw new Error("Xcode has no available iPhone simulator.");
    return newest.udid;
}

/** The operations of the runner that the boot of a simulator uses. */
export interface BootHost {
    /** This function starts `xcrun` with these arguments, and gives its output. It throws when the command fails. */
    readonly xcrun : (...args : string[]) => string;
    /** This function waits for this time, in milliseconds. */
    readonly wait : (ms : number) => Promise<void>;
    /** This function writes a line to the log of the job. */
    readonly print : (line : string) => void;
    /** This function gives a variable to the next steps of the job. */
    readonly setVariable : (name : string, value : string) => void;
}

/** The time that the first Safari of a new simulator gets to start. */
export const FIRST_LAUNCH_MS = 20_000;

/**
 * This function boots the newest available iPhone simulator, waits until it
 * is ready, and gives its UDID to the next steps as `LAG_IOS_UDID`. The iOS
 * project of the browser tests connects to that simulator through safaridriver.
 */
export async function bootNewestIphone(host : BootHost) : Promise<string> {
    const udid = newestIphone(host.xcrun("simctl", "list", "devices", "available", "-j"));
    host.xcrun("simctl", "boot", udid);
    host.print(host.xcrun("simctl", "bootstatus", udid, "-b"));
    host.print(host.xcrun("simctl", "list", "devices", "booted"));
    // The first launch of Safari in a new simulator is slow. safaridriver then can time out while it
    // waits for Safari. Thus launch Safari one time before the tests. A failure here does not stop the job.
    for (const action of ["launch", "terminate"]) {
        try {
            host.print(host.xcrun("simctl", action, udid, SAFARI));
        } catch (error) {
            host.print(`::warning title=iOS simulator::Safari did not ${action}: ${String(error)}`);
        }
        if (action === "launch") await host.wait(FIRST_LAUNCH_MS);
    }
    host.setVariable("LAG_IOS_UDID", udid);
    return udid;
}

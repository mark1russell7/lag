/** The lines of a real log of the job (30 November): safaridriver gave up before a test, and Vitest had no test. */
export const OPEN_FAILURE_OUTPUT : string = [
    " RUN  v4.1.12 /Users/runner/work/lag/lag/packages/lag-integration-tests",
    "\u001b[31m⎯⎯⎯⎯⎯⎯\u001b[39m Unhandled Errors \u001b[31m⎯⎯⎯⎯⎯⎯\u001b[39m",
    "Vitest caught 1 unhandled error during the test run.",
    "Error: WebDriverError: Could not create a session: The session timed out while connecting to a Safari instance. The following asynchronous operation timed out: Finding or launching a compatible remote Safari and waiting for its RWIApplication to appear.",
    " Test Files   (19)",
    "      Tests  no tests",
    "     Errors  1 error",
].join("\n");

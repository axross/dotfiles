// Starts the Simlock daemon by its real path, which is its first argument.
// Simlock starts only when it runs by that path: run through mise's `latest`
// link, it exits at once without an error, and launchd does not restart it.
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const main = realpathSync(process.argv[2]);
// The daemon reads its arguments from argv, so leave it only its own path.
process.argv.splice(1, 2, main);
await import(pathToFileURL(main).href);

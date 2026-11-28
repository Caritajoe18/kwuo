import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { config } from "dotenv";
import { createApp } from "./app.js";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: resolve(projectRoot, ".env") });

const port = Number(process.env.PORT ?? 4000);
const app = createApp();

app.listen(port, () => {
  console.log(`Kwuo API listening on http://localhost:${port}`);
});

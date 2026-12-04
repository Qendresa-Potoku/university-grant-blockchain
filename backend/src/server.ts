import { createApp } from "./app.js";
import { HOST, PORT, STORAGE_DIR } from "./config.js";
import { createFileStore } from "./documents.js";

createApp(createFileStore(STORAGE_DIR))
  .listen(PORT, HOST, () => {
    console.log(`Backend listening on http://${HOST}:${PORT}`);
    console.log(`Documents stored in ${STORAGE_DIR}`);
  })
  .on("error", (error) => {
    console.error(`Could not start the backend: ${error.message}`);
    process.exit(1);
  });

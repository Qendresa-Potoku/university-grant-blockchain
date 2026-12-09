import { createApp } from "./app.js";
import { deploymentLoader } from "./chain.js";
import { DEPLOYMENT_FILE, HOST, PORT, RPC_URL, STORAGE_DIR } from "./config.js";
import { createFileStore } from "./documents.js";
import { EventIndexer } from "./indexer.js";

const indexer = new EventIndexer(deploymentLoader(DEPLOYMENT_FILE, RPC_URL));

createApp(createFileStore(STORAGE_DIR), indexer)
  .listen(PORT, HOST, () => {
    console.log(`Backend listening on http://${HOST}:${PORT}`);
    console.log(`Documents stored in ${STORAGE_DIR}`);
    indexer.start();
  })
  .on("error", (error) => {
    console.error(`Could not start the backend: ${error.message}`);
    process.exit(1);
  });

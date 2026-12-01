const fs = require('fs');
const os = require('os');
const path = require('path');

module.exports = async function globalSetup() {
  if (!process.env.SWC_NATIVE_BINDING_CACHE) {
    process.env.SWC_NATIVE_BINDING_CACHE = path.join(os.tmpdir(), 'swc-native-cache');
  }

  const { bundleWorkflowCode } = require('@temporalio/worker');
  const workflowsPath = path.resolve(__dirname, '../backend/src/temporal/workflows');
  const bundle = await bundleWorkflowCode({ workflowsPath });

  const bundlePath = path.join(os.tmpdir(), `hotel-comparator-wf-bundle-${process.pid}.js`);
  fs.writeFileSync(bundlePath, bundle.code, 'utf8');
  process.env.TEST_WORKFLOW_BUNDLE_PATH = bundlePath;
};

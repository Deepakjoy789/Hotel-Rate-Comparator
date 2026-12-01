const fs = require('fs');

module.exports = async function globalTeardown() {
  const bundlePath = process.env.TEST_WORKFLOW_BUNDLE_PATH;
  if (bundlePath && fs.existsSync(bundlePath)) {
    fs.unlinkSync(bundlePath);
  }
};

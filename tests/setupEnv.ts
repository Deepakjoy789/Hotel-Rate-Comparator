import os from 'os';
import path from 'path';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'error';

if (!process.env.SWC_NATIVE_BINDING_CACHE) {
  process.env.SWC_NATIVE_BINDING_CACHE = path.join(os.tmpdir(), 'swc-native-cache');
}

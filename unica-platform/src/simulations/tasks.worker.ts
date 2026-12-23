import { perform, type Task } from './perform';

self.onmessage = (e: MessageEvent<Task>) => self.postMessage(perform(e.data));
// Tells the page that background work is allowed here.
self.postMessage('ready');

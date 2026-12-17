import { statsHandler } from '../server/stats-handler.mjs';
export default (req, res) => statsHandler(req, res);

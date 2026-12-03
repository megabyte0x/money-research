import { handleCanvasRequest } from '../../scripts/canvas-server.mjs';

export const GET = request => handleCanvasRequest(request);
export const POST = request => handleCanvasRequest(request);

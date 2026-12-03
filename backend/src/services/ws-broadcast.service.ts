import { WebSocket, WebSocketServer } from 'ws';

let wssInstance: WebSocketServer | null = null;

export interface TicketBroadcastPayload {
  type: 'TICKET_LOCATION_UPDATE' | 'TICKET_STATUS_UPDATE';
  ticketId: number;
  zoneId?: number | null;
  assignedToId?: number | null;
  data: any;
}

export function registerWebSocketServer(wss: WebSocketServer): void {
  wssInstance = wss;
}

export function broadcastTicketEvent(payload: TicketBroadcastPayload): void {
  if (!wssInstance) return;

  const message = JSON.stringify({
    ...payload,
    timestamp: new Date().toISOString(),
  });

  wssInstance.clients.forEach((client) => {
    if (client.readyState !== WebSocket.OPEN) return;

    const customClient = client as any;
    const role = customClient.userRole;
    const userId = customClient.userId ? Number(customClient.userId) : null;

    // Broadcast to coordinators/leads/admins and the assigned service person
    const isCoordinator =
      role === 'ADMIN' ||
      role === 'ZONE_MANAGER' ||
      role === 'ZONE_USER' ||
      role === 'EXPERT_HELPDESK';

    const isAssignedEngineer =
      userId !== null &&
      payload.assignedToId !== null &&
      payload.assignedToId !== undefined &&
      userId === Number(payload.assignedToId);

    if (isCoordinator || isAssignedEngineer) {
      try {
        client.send(message);
      } catch {
        // Ignore individual broken socket sends
      }
    }
  });
}

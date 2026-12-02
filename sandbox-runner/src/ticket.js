import { jwtVerify } from 'jose';

export const TICKET_AUDIENCE = 'cx-sandbox';

/**
 * A ticket is a short-lived pass signed by the CreaditorX server after it checked who
 * the user is. It names one user and one project; the runner trusts nothing else.
 */
export async function verifyTicket(ticket, secret) {
  const { payload } = await jwtVerify(ticket, new TextEncoder().encode(secret), {
    algorithms: ['HS256'],
    audience: TICKET_AUDIENCE,
    requiredClaims: ['sub', 'exp', 'pid'],
  });

  if (typeof payload.sub !== 'string' || typeof payload.pid !== 'string' || !payload.sub || !payload.pid) {
    throw new Error('Ticket is missing the user or project');
  }

  return { userId: payload.sub, projectId: payload.pid };
}

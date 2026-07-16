/**
 * Pure authorization/logic helpers for the social graph. Kept free of DB and
 * HTTP so they can be unit-tested in isolation and reused by the route handlers.
 */

export interface FriendshipRow {
  userId: string
  friendId: string
  status: string // 'pending' | 'accepted' (SQLite has no native enum)
}

/** True if `a` and `b` are accepted friends. Direction-agnostic. */
export function areFriends(a: string, b: string, rels: FriendshipRow[]): boolean {
  return rels.some(
    (r) =>
      r.status === 'accepted' &&
      ((r.userId === a && r.friendId === b) || (r.userId === b && r.friendId === a)),
  )
}

/**
 * Decide the outcome of a friend request from `me` → `target`.
 * Returns an action the caller should perform against the DB.
 */
export type FriendRequestAction =
  | { kind: 'accept_existing' } // they already requested us → accept
  | { kind: 'create_pending' } // new outgoing request
  | { kind: 'already_friends' }
  | { kind: 'already_sent' }
  | { kind: 'self' }
  | { kind: 'not_found' }

export function evaluateFriendRequest(
  me: string,
  target: string | null | undefined,
  existing: FriendshipRow[],
): FriendRequestAction {
  if (!target) return { kind: 'not_found' }
  if (target === me) return { kind: 'self' }

  const rel = existing.find(
    (r) =>
      (r.userId === me && r.friendId === target) ||
      (r.userId === target && r.friendId === me),
  )
  if (!rel) return { kind: 'create_pending' }
  if (rel.status === 'accepted') return { kind: 'already_friends' }
  // pending
  if (rel.userId === me) return { kind: 'already_sent' }
  return { kind: 'accept_existing' }
}

/** Can `viewer` manage (accept/reject/remove) a relationship row? */
export function canManageFriendship(
  viewer: string,
  rel: { userId: string; friendId: string; status: string },
  action: 'accept' | 'reject' | 'remove',
): boolean {
  if (action === 'accept' || action === 'reject') {
    return rel.friendId === viewer && rel.status === 'pending'
  }
  // remove
  return rel.userId === viewer || rel.friendId === viewer
}

/** Can `me` send a direct message to `peer`? Only accepted friends. */
export function canMessage(me: string, peer: string, rels: FriendshipRow[]): boolean {
  if (me === peer) return false
  return areFriends(me, peer, rels)
}

/** Can `me` share an item with `peer`? Only accepted friends. */
export function canShare(me: string, peer: string, rels: FriendshipRow[]): boolean {
  if (me === peer) return false
  return areFriends(me, peer, rels)
}

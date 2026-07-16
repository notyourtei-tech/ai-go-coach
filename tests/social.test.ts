import { describe, it, expect } from 'vitest'
import {
  areFriends,
  evaluateFriendRequest,
  canManageFriendship,
  canMessage,
  canShare,
  type FriendshipRow,
} from '@/lib/social/relations'

const rel = (userId: string, friendId: string, status: FriendshipRow['status'] = 'accepted'): FriendshipRow => ({
  userId,
  friendId,
  status,
})

describe('areFriends', () => {
  const rels = [rel('a', 'b')]
  it('detects accepted friendship in either direction', () => {
    expect(areFriends('a', 'b', rels)).toBe(true)
    expect(areFriends('b', 'a', rels)).toBe(true)
  })
  it('returns false for non-friends', () => {
    expect(areFriends('a', 'c', rels)).toBe(false)
  })
  it('ignores pending relationships', () => {
    expect(areFriends('a', 'b', [rel('a', 'b', 'pending')])).toBe(false)
  })
})

describe('evaluateFriendRequest', () => {
  it('blocks self-friending', () => {
    expect(evaluateFriendRequest('a', 'a', []).kind).toBe('self')
  })
  it('returns not_found when target missing', () => {
    expect(evaluateFriendRequest('a', undefined, []).kind).toBe('not_found')
  })
  it('creates pending for new request', () => {
    expect(evaluateFriendRequest('a', 'b', []).kind).toBe('create_pending')
  })
  it('flags already friends', () => {
    expect(evaluateFriendRequest('a', 'b', [rel('a', 'b')]).kind).toBe('already_friends')
  })
  it('flags already sent', () => {
    expect(evaluateFriendRequest('a', 'b', [rel('a', 'b', 'pending')]).kind).toBe('already_sent')
  })
  it('accepts an incoming pending request', () => {
    // b requested a → a now requests b → should accept immediately
    expect(evaluateFriendRequest('a', 'b', [rel('b', 'a', 'pending')]).kind).toBe('accept_existing')
  })
})

describe('canManageFriendship', () => {
  const r = { userId: 'a', friendId: 'b', status: 'pending' }
  it('lets the addressee accept/reject', () => {
    expect(canManageFriendship('b', r, 'accept')).toBe(true)
    expect(canManageFriendship('b', r, 'reject')).toBe(true)
  })
  it('blocks a third party', () => {
    expect(canManageFriendship('c', r, 'accept')).toBe(false)
  })
  it('lets either party remove', () => {
    expect(canManageFriendship('a', r, 'remove')).toBe(true)
    expect(canManageFriendship('b', r, 'remove')).toBe(true)
  })
  it('blocks accept on a non-pending row', () => {
    expect(canManageFriendship('b', { ...r, status: 'accepted' }, 'accept')).toBe(false)
  })
})

describe('canMessage / canShare', () => {
  const rels = [rel('a', 'b')]
  it('allows messaging between friends', () => {
    expect(canMessage('a', 'b', rels)).toBe(true)
  })
  it('blocks messaging yourself', () => {
    expect(canMessage('a', 'a', rels)).toBe(false)
  })
  it('blocks messaging non-friends', () => {
    expect(canMessage('a', 'c', rels)).toBe(false)
  })
  it('mirrors for sharing', () => {
    expect(canShare('b', 'a', rels)).toBe(true)
    expect(canShare('a', 'c', rels)).toBe(false)
  })
})

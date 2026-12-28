import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { Role, type SessionUser } from '@osint/types';
import { AccessControlService } from '../src/common/access-control.service';
import type { PrismaService } from '../src/modules/prisma/prisma.service';

const admin = { id: 'admin-1', role: Role.ADMIN } as SessionUser;
const alice = { id: 'alice', role: Role.ANALYST } as SessionUser;
const bob = { id: 'bob', role: Role.ANALYST } as SessionUser;

function createService() {
  const prisma = {
    investigation: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'inv-alice' ? { ownerId: 'alice' } : null,
    },
    entity: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === 'ent-shared') {
          return {
            createdById: 'alice',
            investigations: [{ investigation: { ownerId: 'bob' } }],
          };
        }
        if (where.id === 'ent-private') {
          return {
            createdById: 'alice',
            investigations: [{ investigation: { ownerId: 'alice' } }],
          };
        }
        return null;
      },
    },
    evidence: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'ev-alice' ? { investigation: { ownerId: 'alice' } } : null,
    },
  };
  return new AccessControlService(prisma as unknown as PrismaService);
}

test('AccessControlService изолирует расследования, сущности и улики между пользователями (IDOR)', async () => {
  const ac = createService();

  // Investigation access
  assert.equal(await ac.canAccessInvestigation(admin, 'inv-alice'), true);
  assert.equal(await ac.canAccessInvestigation(alice, 'inv-alice'), true);
  assert.equal(await ac.canAccessInvestigation(bob, 'inv-alice'), false);
  assert.equal(await ac.canAccessInvestigation(alice, 'inv-missing'), false);

  // Entity access (owner, shared investigation, private entity)
  assert.equal(await ac.canAccessEntity(admin, 'ent-private'), true);
  assert.equal(await ac.canAccessEntity(alice, 'ent-private'), true);
  assert.equal(await ac.canAccessEntity(bob, 'ent-private'), false);
  assert.equal(await ac.canAccessEntity(bob, 'ent-shared'), true);
  assert.equal(await ac.canAccessEntity(alice, 'ent-missing'), false);

  // Evidence access
  assert.equal(await ac.canAccessEvidence(admin, 'ev-alice'), true);
  assert.equal(await ac.canAccessEvidence(alice, 'ev-alice'), true);
  assert.equal(await ac.canAccessEvidence(bob, 'ev-alice'), false);
});

test('AccessControlService строит корректные Prisma where-фильтры для ADMIN и ANALYST', () => {
  const ac = createService();
  assert.deepEqual(ac.investigationAccessWhere(admin), {});
  assert.deepEqual(ac.investigationAccessWhere(bob), { ownerId: 'bob' });
  assert.deepEqual(ac.entityAccessWhere(admin), {});
  assert.deepEqual(ac.entityAccessWhere(bob), {
    OR: [
      { createdById: 'bob' },
      { investigations: { some: { investigation: { ownerId: 'bob' } } } },
    ],
  });
});

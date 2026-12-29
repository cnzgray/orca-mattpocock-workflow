import { expect, it } from 'vitest'
import { resolveMembers } from './bot-target.ts'

const setup = { repoId: 'r', memberId: 'a', path: '/r', setupState: 'ready', hostId: 'local', projectId: 'p', kind: 'git' }
const member = { id: 'a', kind: 'git', repoId: 'r', remote: 'github.com/o/r', host: null, direct: 0 }
const project = { id: 'p', sources: ['r'], members: [member], remote: null, kind: 'git' }

it('a second member without a setup still requires a choice', () => {
  const second = { ...member, id: 'b', repoId: 'other' }
  expect(resolveMembers({ ...project, members: [member, second] }, [setup])).toMatchObject({
    multiple: true, candidates: [{ repoId: 'r' }],
  })
})

it('includes only distinct Git members with matching local setup identity', () => {
  const second = { ...member, id: 'b', repoId: 'other', remote: 'gitlab.com/o/r' }
  const folder = { ...member, id: 'c', repoId: 'folder', kind: 'folder' }
  const multi = { ...project, members: [member, second, folder] }
  const other = { ...setup, memberId: 'b', repoId: 'other', path: '/second' }
  expect(resolveMembers(multi, [setup, other, { ...setup, memberId: 'c', repoId: 'folder', kind: 'folder' }]))
    .toMatchObject({ multiple: true, candidates: [
      { repoId: 'r', remote: 'github.com/o/r' }, { repoId: 'other', remote: 'gitlab.com/o/r' },
    ] })
  expect(() => resolveMembers(multi, [setup, { ...other, memberId: 'a' }])).toThrow('identity')
  expect(() => resolveMembers(multi, [setup, { ...other, repoId: 'unrelated' }])).toThrow('identity')
})

it.each([{ connectionId: 'ssh' }, { executionHostId: 'remote' }, { runtimeOwnerEnvironmentId: 'paired' }])(
  'rejects a conflicting transport %o', override => {
    expect(() => resolveMembers(project, [{ ...setup, ...override }])).toThrow('host')
  },
)

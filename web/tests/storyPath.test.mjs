import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildStoryTree, eventNpc, flattenStoryBranches, readStoryPath, sceneEventDialogue, storyChapters, storyText, storyTitle } from '../src/services/storyPath.ts';

const folder = new URL('../public/assets/original/', import.meta.url);
const index = JSON.parse(readFileSync(new URL('index.json', folder), 'utf8'));
const bytes = readFileSync(new URL('data.bin', folder));
const story = readStoryPath({
  files: index.files,
  read(path) {
    const { offset, length } = index.files.find((entry) => entry.path === path);
    return bytes.buffer.slice(bytes.byteOffset + offset, bytes.byteOffset + offset + length);
  },
});

test('main milestones follow the original journal and scene progression', () => {
  assert.equal(story.main.length, 49);
  assert.deepEqual(storyChapters.flatMap(({ from, to }) => Array.from({ length: to - from + 1 }, (_, index) => from + index)),
    story.main.map(({ id }) => id));
  const first = story.main[0];
  assert.equal(storyTitle(first), 'Vòng loại sơ khảo');
  assert.match(storyText(first.instructions[0]), /Thỏ Di Lặc Bunny/);
  assert.equal(first.starts[0].location.room.name, 'Thủy Mộc Thôn');
  assert.equal(first.next[0].event.id, story.main[1].starts[0].event.id);
  assert.equal(story.main[36].starts.length, 1);
  for (const entry of story.main) {
    assert.ok(entry.starts.some(({ event }) => event.commands.some(({ opcode, args }) => opcode === 45 && args[0] === entry.id)));
  }
  const override = { [first.journal]: { '0:0:0': 'Mốc sửa trong Studio' } };
  assert.equal(storyTitle(first, override), 'Mốc sửa trong Studio');
  assert.equal(first.titles[0], 'Vòng loại sơ khảo');
});

test('board quests resolve giver and return events from the native quest table', () => {
  assert.equal(story.side.length, 28);
  assert.ok(story.side.every((entry) => entry.starts[0].event.commands[0].args[0] === entry.id && entry.next.length === 1));
  const first = story.side[0];
  assert.equal(first.starts[0].event.id, 7);
  assert.equal(first.next[0].event.id, 8);
  assert.ok(eventNpc(first.starts[0]));
  const event = story.main[0].starts[0];
  const writable = sceneEventDialogue(event);
  assert.ok(writable.length);
  assert.ok(writable.every((id) => !event.event.commands.some(({ opcode, textIds }) => opcode !== 4 && textIds.includes(id))));
});

test('the complete tree shows each quest once and attaches confirmed relationships', () => {
  const npcs = [{ id: 'thuy-moc', mapId: 2 }, { id: 'shared-map', mapId: 4 }];
  const { chapters, independent } = buildStoryTree(story, npcs);
  const nodes = chapters.flatMap(({ nodes }) => nodes);
  assert.deepEqual(nodes.map(({ entry }) => entry.id), story.main.map(({ id }) => id));
  assert.ok(nodes[0].branches.some(({ key, relation }) => key === 'custom-thuy-moc' && relation === 'location'));
  assert.ok(independent.some(({ key, relation }) => key === 'custom-shared-map' && relation === 'independent'));
  const branches = flattenStoryBranches([...nodes.flatMap((node) => node.branches), ...independent]);
  assert.equal(new Set(branches.map(({ key }) => key)).size, branches.length);
  assert.equal(branches.filter(({ kind }) => kind === 'side').length, story.side.length);
  assert.ok(nodes.some(({ branches }) => branches.some(({ relation }) => relation === 'prerequisite')));
  assert.ok(branches.some(({ children }) => children.length > 0));
  for (const branch of branches) {
    if (branch.kind !== 'side') continue;
    for (const child of branch.children) {
      assert.equal(child.kind, 'side');
      assert.equal(child.relation, 'prerequisite');
      const [scene, room, event] = child.entry.starts[0].event.commands[0].args.slice(5, 8);
      assert.ok([...branch.entry.starts, ...branch.entry.next].some((ref) =>
        ref.location.scene === scene && ref.location.room.id === room && ref.event.id === event));
    }
  }
  for (const { entry, branches } of nodes) {
    for (const branch of branches) {
      if (branch.kind !== 'side') continue;
      const start = branch.entry.starts[0];
      if (branch.relation === 'prerequisite') {
        const [scene, room, event] = start.event.commands[0].args.slice(5, 8);
        assert.ok(entry.starts.some((ref) => ref.location.scene === scene && ref.location.room.id === room && ref.event.id === event));
      } else {
        assert.ok(entry.starts.some(({ location }) => location.key === start.location.key));
      }
    }
  }
});

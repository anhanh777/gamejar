import { ArrowDown, BookOpen, ChevronDown, Flag, GitBranch, Route } from 'lucide-react';
import type { NativeEdits } from '../services/nativeEdits';
import { flattenStoryBranches, storyTitle, type buildStoryTree, type StoryBranch } from '../services/storyPath';

interface Props {
  tree: ReturnType<typeof buildStoryTree>;
  edits?: NativeEdits;
  selected: string;
  matches: Set<string>;
  collapsed: ReadonlySet<number>;
  onToggle: (chapter: number) => void;
  onSelect: (key: string) => void;
}

export const branchTitle = (branch: StoryBranch, edits: NativeEdits | undefined) =>
  branch.kind === 'side' ? storyTitle(branch.entry, edits) : branch.npc.quest?.title || branch.npc.name;

export function StoryTreeDiagram({ tree, edits, selected, matches, collapsed, onToggle, onSelect }: Props) {
  const branchList = (branches: StoryBranch[], nested = false) => <ul className={'story-graph-branches' + (nested ? ' story-graph-branch-children' : '')}>
    {branches.map((branch) => {
      const custom = branch.kind === 'custom';
      const relation = branch.relation === 'prerequisite' ? 'Sau sự kiện này'
        : branch.relation === 'location' ? 'Cùng phòng' : '';
      return <li key={branch.key} className={branch.relation === 'prerequisite' ? 'story-branch-prerequisite' : undefined}>
        <button className={'story-graph-node story-graph-branch' + (custom ? ' story-graph-custom' : '')} type="button"
          data-story-node={branch.key} data-match={matches.has(branch.key) || undefined}
          aria-pressed={selected === branch.key} onClick={() => onSelect(branch.key)}>
          {custom ? <Flag size={17} aria-hidden="true" /> : <BookOpen size={17} aria-hidden="true" />}
          <span><strong>{branchTitle(branch, edits)}</strong>
            <small>{custom ? (branch.npc.quest ? 'Nhiệm vụ tự tạo' : 'NPC chưa giao nhiệm vụ') : 'Nhiệm vụ phụ'}
              {relation && ' · ' + relation}</small></span>
        </button>
        {branch.children.length > 0 && <details className="story-graph-subtree">
          <summary><GitBranch size={14} aria-hidden="true" /> Nhánh tiếp theo ({flattenStoryBranches(branch.children).length})</summary>
          {branchList(branch.children, true)}
        </details>}
      </li>;
    })}
  </ul>;

  return <div className="story-graph" aria-label="Sơ đồ toàn bộ cốt truyện">
    <div className={'story-graph-row story-graph-origin' + (tree.independent.length ? ' has-branches' : '')}>
      <div className="story-graph-terminal"><Route size={20} aria-hidden="true" /> Bắt đầu cốt truyện</div>
      {tree.independent.length > 0 && <details className="story-graph-independent">
        <summary><GitBranch size={17} aria-hidden="true" /> Nhiệm vụ ngoài tuyến ({flattenStoryBranches(tree.independent).length})</summary>
        {branchList(tree.independent)}
      </details>}
    </div>
    {tree.chapters.map(({ id, name, nodes }) => {
      const isCollapsed = collapsed.has(id);
      const branchCount = nodes.reduce((total, node) => total + flattenStoryBranches(node.branches).length, 0);
      return <section className="story-graph-chapter" key={id} aria-label={name} data-story-chapter={id}>
        <div className="story-graph-row">
          <button className="story-graph-chapter-toggle" type="button" aria-expanded={!isCollapsed} onClick={() => onToggle(id)}>
            <span><strong>{name}</strong><small>{nodes.length} mốc{branchCount > 0 && ' · ' + branchCount + ' nhánh'}</small></span>
            <ChevronDown size={17} aria-hidden="true" />
          </button>
        </div>
        {!isCollapsed && <ol className="story-graph-milestones">
          {nodes.map(({ entry, branches }) => {
            const key = 'main-' + entry.id;
            return <li key={key} className={'story-graph-row' + (branches.length ? ' has-branches' : '')}>
              <button type="button" className="story-graph-node story-graph-main" data-story-node={key}
                data-match={matches.has(key) || undefined} aria-pressed={selected === key} onClick={() => onSelect(key)}>
                <span className="story-graph-number">{entry.id + 1}</span>
                <span><strong>{storyTitle(entry, edits)}</strong><small>{entry.starts[0]?.location.room.name ?? 'Nhật ký JAR'}</small></span>
              </button>
              {branches.length > 0 && branchList(branches)}
              <ArrowDown className="story-wire-arrow" size={12} aria-hidden="true" />
            </li>;
          })}
        </ol>}
      </section>;
    })}
    <div className="story-graph-row"><div className="story-graph-terminal story-graph-end">
      <Flag size={20} aria-hidden="true" /> Kết thúc lộ trình
    </div></div>
  </div>;
}

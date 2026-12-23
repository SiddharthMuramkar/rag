// A browser translates a page by taking its words out and putting others in. React isn't told. When such words change
// later, React writes where nobody can see it, or looks for a text that's gone and the whole page breaks down.
//
// So this remembers how React had left every place that somebody else changed. Just before React touches such a place
// again, it's put back that way. The browser sees new words appear, and translates those.
//
// Chrome, Edge and Google's own extension join texts that stand side by side, then put <font> elements in their place.
// Firefox empties a paragraph and puts one long text back. All of them work outside the page's own scripts, which is how
// their changes can be told from React's: React's go through the functions below.

/** How React had left a place, and what somebody else has put there since. */
interface Left {
  nodes: readonly Node[];
  words: ReadonlyMap<Text, string>;
  strangers: Set<Node>;
}

const isText = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE;

/** The child of `place` that `node` is, or is wrapped in. */
function standsIn(place: Node, node: Node | null): Node | null {
  for (let at = node; at; at = at.parentNode) if (at.parentNode === place) return at;
  return null;
}

/** What a place held before these changes, worked out by undoing them from last to first. */
function undone(place: Node, changes: readonly MutationRecord[]): Node[] {
  const nodes: Node[] = [...place.childNodes];
  for (const { addedNodes, removedNodes, nextSibling } of [...changes].reverse()) {
    for (const node of addedNodes) if (nodes.includes(node)) nodes.splice(nodes.indexOf(node), 1);
    const next = nextSibling ? nodes.indexOf(nextSibling) : -1;
    nodes.splice(next < 0 ? nodes.length : next, 0, ...removedNodes);
  }
  return nodes;
}

/** Start watching the page. Returns a way to stop, for tests. */
export function keepTranslatedPagesAlive(root: Node = document.documentElement): () => void {
  const { insertBefore, appendChild, removeChild } = Node.prototype;
  const textContent = Object.getOwnPropertyDescriptor(Node.prototype, "textContent")!;
  const nodeValue = Object.getOwnPropertyDescriptor(Node.prototype, "nodeValue")!;

  const left = new WeakMap<Node, Left>();
  const homes = new WeakMap<Node, Node>();
  const watcher = new MutationObserver(look);

  /** Take in what somebody else has done to the page. */
  function look(records: readonly MutationRecord[]): void {
    const said = new Map<Node, string>();
    const places = new Map<Node, MutationRecord[]>();
    const arrived = new Set<Node>();
    for (const record of records) {
      if (record.type === "characterData") {
        if (!said.has(record.target)) said.set(record.target, record.oldValue ?? "");
        continue;
      }
      for (const node of record.addedNodes) arrived.add(node);
      const changes = places.get(record.target);
      if (changes) changes.push(record);
      else places.set(record.target, [record]);
    }
    for (const [place, changes] of places) {
      if (!left.has(place)) {
        // Words that go away, or something that turns up elsewhere. Anything else is no translation.
        if (!changes.some(({ removedNodes }) => [...removedNodes].some((node) => isText(node) || arrived.has(node)))) continue;
        const nodes = undone(place, changes);
        const words = new Map(nodes.filter(isText).map((text) => [text, said.get(text) ?? text.data]));
        left.set(place, { nodes, words, strangers: new Set() });
        for (const node of nodes) homes.set(node, place);
      }
      const { nodes, strangers } = left.get(place)!;
      for (const { addedNodes } of changes) for (const node of addedNodes) if (!nodes.includes(node)) strangers.add(node);
    }
  }

  function putBack(place: Node): void {
    const was = left.get(place);
    if (!was) return;
    left.delete(place);
    for (const stranger of was.strangers) {
      if (stranger.parentNode !== place) continue;
      const home = homes.get(stranger);
      if (home && home !== place && left.has(home)) putBack(home); // it came from a neighbour, for the word order
      else removeChild.call(place, stranger);
    }
    for (const [text, words] of was.words) if (text.data !== words) nodeValue.set!.call(text, words);
    let at = place.firstChild;
    for (const node of was.nodes) {
      if (node === at) at = at.nextSibling;
      else insertBefore.call(place, node, at);
    }
  }

  /** Make a change of our own, after taking in everybody else's and without mistaking it for one of those. */
  function change(make: () => void): void {
    look(watcher.takeRecords());
    make();
    watcher.takeRecords();
  }

  Object.assign(Node.prototype, {
    removeChild(this: Node, child: Node): Node {
      change(() => {
        putBack(this);
        const there = standsIn(this, child);
        if (there) removeChild.call(this, there); // if it's already gone, there's nothing left to do
      });
      return child;
    },
    insertBefore(this: Node, node: Node, next: Node | null): Node {
      change(() => {
        putBack(this);
        insertBefore.call(this, node, standsIn(this, next));
      });
      return node;
    },
    appendChild(this: Node, node: Node): Node {
      change(() => {
        putBack(this);
        appendChild.call(this, node);
      });
      return node;
    },
  });
  Object.defineProperty(Node.prototype, "textContent", {
    ...textContent,
    set(this: Node, words: string | null) {
      change(() => {
        left.delete(this);
        textContent.set!.call(this, words);
      });
    },
  });
  Object.defineProperty(Text.prototype, "nodeValue", {
    ...nodeValue,
    set(this: Text, words: string | null) {
      change(() => {
        const home = homes.get(this);
        if (home) putBack(home);
        nodeValue.set!.call(this, words);
      });
    },
  });

  watcher.observe(root, { subtree: true, childList: true, characterData: true, characterDataOldValue: true });
  return () => {
    watcher.disconnect();
    Object.assign(Node.prototype, { insertBefore, appendChild, removeChild });
    Object.defineProperty(Node.prototype, "textContent", textContent);
    Reflect.deleteProperty(Text.prototype, "nodeValue");
  };
}

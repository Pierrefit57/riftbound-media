import React from 'react';
import { Extension, Mark, Node, mergeAttributes } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import Image from '@tiptap/extension-image';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import type { NodeViewProps } from '@tiptap/react';

const h = React.createElement;

export type BadgeColor = 'lime' | 'teal' | 'red' | 'magenta' | 'gray';
export type LayoutVariant = 'left' | 'right' | 'dual' | 'triple';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    textStyleColorAndSize: {
      setTextColor: (color: string) => ReturnType;
      unsetTextColor: () => ReturnType;
      setFontSize: (size: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
    keywordBadge: {
      toggleKeywordBadge: (color: BadgeColor) => ReturnType;
    };
    energyIcon: {
      insertEnergyIcon: (value: string) => ReturnType;
    };
    tcgIcon: {
      insertTcgIcon: (filename: string) => ReturnType;
    };
    articleImage: {
      setImageAttributes: (attrs: { width?: string | null; align?: string | null; alt?: string | null }) => ReturnType;
    };
    voletBlock: {
      insertVoletBlock: (title?: string) => ReturnType;
    };
    spoilerBlock: {
      insertSpoilerBlock: () => ReturnType;
    };
    youtubeBlock: {
      insertYoutubeBlock: (input: string) => ReturnType;
    };
    videoBlock: {
      insertVideoBlock: (src: string) => ReturnType;
    };
    layoutSection: {
      insertLayoutSection: (variant: LayoutVariant) => ReturnType;
    };
  }
}

export function extractYoutubeId(input: string): string | null {
  const trimmed = (input || '').trim();
  const urlMatch = trimmed.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/
  );
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

/**
 * Adds `color` and `fontSize` global attributes onto `@tiptap/extension-text-style`
 * (avoids the v3/v2 package version mismatch on `@tiptap/extension-color`).
 */
export const TextStyleColorAndSize = Extension.create({
  name: 'textStyleColorAndSize',

  addOptions() {
    return {
      types: ['textStyle'],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          color: {
            default: null,
            parseHTML: (element) => element.style.color?.replace(/['"]+/g, '') || null,
            renderHTML: (attributes) => {
              if (!attributes.color) return {};
              return { style: `color: ${attributes.color}` };
            },
          },
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {};
              const val = String(attributes.fontSize);
              const normalized = /^\d+$/.test(val) ? `${val}px` : val;
              return { style: `font-size: ${normalized}` };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setTextColor:
        (color: string) =>
        ({ chain }) =>
          chain().setMark('textStyle', { color }).run(),
      unsetTextColor:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { color: null }).removeEmptyTextStyle().run(),
      setFontSize:
        (size: string) =>
        ({ chain }) => {
          const normalized = /^\d+$/.test(size) ? `${size}px` : size;
          return chain().setMark('textStyle', { fontSize: normalized }).run();
        },
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    };
  },
});

/**
 * TCG Keyword Badge mark (`<span class="badge-keyword badge-keyword-lime">...</span>`).
 */
export const KeywordBadge = Mark.create({
  name: 'keywordBadge',
  inclusive: false,

  addAttributes() {
    return {
      color: {
        default: 'lime' as BadgeColor,
        parseHTML: (element) => {
          const match = element.className.match(/badge-keyword-(lime|teal|red|magenta|gray)/);
          return (match ? match[1] : 'lime') as BadgeColor;
        },
        renderHTML: (attributes) => ({
          class: `badge-keyword badge-keyword-${attributes.color || 'lime'}`,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span.badge-keyword' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      toggleKeywordBadge:
        (color: BadgeColor) =>
        ({ commands, state }) => {
          if (state.selection.empty) {
            return commands.insertContent({
              type: 'text',
              text: 'MOT-CLÉ',
              marks: [{ type: this.name, attrs: { color } }],
            });
          }
          return commands.toggleMark(this.name, { color });
        },
    };
  },
});

/**
 * Inline Energy Icon (`<span class="icon-energy">3</span>`).
 */
export const EnergyIcon = Node.create({
  name: 'energyIcon',
  inline: true,
  group: 'inline',
  atom: true,

  addAttributes() {
    return {
      value: {
        default: '1',
        parseHTML: (element) => element.textContent?.trim() || '1',
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span.icon-energy' }];
  },

  renderHTML({ node }) {
    return ['span', { class: 'icon-energy' }, String(node.attrs.value ?? '1')];
  },

  addCommands() {
    return {
      insertEnergyIcon:
        (value: string) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { value: String(value) } }),
    };
  },
});

/**
 * Inline TCG Icon (`<img src="/assets/icons/..." class="icon-tcg" alt="..." />`).
 * High priority ensures it matches before `ArticleImage`.
 */
export const TcgIcon = Node.create({
  name: 'tcgIcon',
  inline: true,
  group: 'inline',
  atom: true,
  priority: 1000,

  addAttributes() {
    return {
      src: { default: '' },
      name: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'img.icon-tcg',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          return {
            src: el.getAttribute('src') || '',
            name: el.getAttribute('alt') || '',
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'img',
      mergeAttributes({
        src: HTMLAttributes.src,
        alt: HTMLAttributes.name || '',
        class: 'icon-tcg',
      }),
    ];
  },

  addCommands() {
    return {
      insertTcgIcon:
        (filename: string) =>
        ({ commands }) => {
          const name = filename.replace(/\.png$/i, '');
          return commands.insertContent({
            type: this.name,
            attrs: { src: `/assets/icons/${filename}`, name },
          });
        },
    };
  },
});

/**
 * Extended Image node supporting width (e.g. 50%) and alignment (left/center/right),
 * while also parsing legacy `div.image-center-block` wrappers.
 */
export const ArticleImage = Image.extend({
  name: 'image',

  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: () => null,
        renderHTML: () => ({}),
      },
      align: {
        default: null,
        parseHTML: () => null,
        renderHTML: () => ({}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div.image-center-block',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          const img = el.querySelector('img');
          if (!img) return false;
          return {
            src: img.getAttribute('src'),
            alt: img.getAttribute('alt'),
            title: img.getAttribute('title'),
            width: el.style.maxWidth || img.style.width || null,
            align: 'center',
          };
        },
      },
      {
        tag: 'img:not(.icon-tcg):not(.youtube-thumbnail)',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          const ml = el.style.marginLeft;
          const mr = el.style.marginRight;
          let align: string | null = null;
          if (ml === 'auto' && mr === 'auto') align = 'center';
          else if (ml === 'auto') align = 'right';
          return {
            src: el.getAttribute('src'),
            alt: el.getAttribute('alt'),
            title: el.getAttribute('title'),
            width: el.style.width || null,
            align,
          };
        },
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    const styles: string[] = [];
    if (node.attrs.width) {
      styles.push(`width: ${node.attrs.width}`, 'max-width: 100%');
    }
    if (node.attrs.align === 'center') {
      styles.push('display: block', 'margin-left: auto', 'margin-right: auto');
    } else if (node.attrs.align === 'right') {
      styles.push('display: block', 'margin-left: auto');
    }
    return [
      'img',
      mergeAttributes(
        this.options.HTMLAttributes,
        HTMLAttributes,
        styles.length > 0 ? { style: styles.join('; ') } : {}
      ),
    ];
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setImageAttributes:
        (attrs) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, attrs),
    };
  },
});

/**
 * Ensures there is always a clickable trailing paragraph at the end of the
 * document AND at the end of every Volet / Spoiler container, just like Notion.
 */
export const TrailingNode = Extension.create({
  name: 'trailingNode',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('trailingNode'),
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const paragraphType = newState.schema.nodes.paragraph;
          if (!paragraphType) return null;

          const insertPositions: number[] = [];
          const containerTypes = new Set(['voletBlock', 'spoilerBlock']);

          newState.doc.descendants((node, pos) => {
            if (containerTypes.has(node.type.name)) {
              const last = node.lastChild;
              if (last && last.type !== paragraphType) {
                insertPositions.push(pos + node.nodeSize - 1);
              }
            }
          });

          const docLast = newState.doc.lastChild;
          if (docLast && docLast.type !== paragraphType) {
            insertPositions.push(newState.doc.content.size);
          }

          if (insertPositions.length === 0) return null;

          insertPositions.sort((a, b) => b - a);
          const tr = newState.tr;
          for (const pos of insertPositions) {
            tr.insert(pos, paragraphType.create());
          }
          return tr;
        },
      }),
    ];
  },
});

/* ------------------------------------------------------------------ */
/* React NodeViews (clean, hover-only chrome + Notion insertion lines) */
/* ------------------------------------------------------------------ */

function insertParagraphRelative(
  editor: NodeViewProps['editor'],
  getPos: NodeViewProps['getPos'],
  nodeSize: number,
  position: 'before' | 'after'
) {
  const pos = typeof getPos === 'function' ? getPos() : null;
  if (typeof pos !== 'number') return;
  const insertPos = position === 'before' ? pos : pos + nodeSize;
  editor
    .chain()
    .insertContentAt(insertPos, { type: 'paragraph' })
    .focus(insertPos + 1)
    .run();
}

/**
 * Invisible hover zones above and below a block that illuminate a thin orange
 * Notion-style insertion line on hover. Clicking inserts a paragraph and focuses it.
 */
function renderHoverInsertionLines(
  editor: NodeViewProps['editor'],
  getPos: NodeViewProps['getPos'],
  nodeSize: number
) {
  return [
    h(
      'div',
      {
        key: 'ins-top',
        contentEditable: false,
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          insertParagraphRelative(editor, getPos, nodeSize, 'before');
        },
        className:
          'group/ins absolute -top-1.5 inset-x-0 h-3 z-20 flex items-center cursor-text',
        title: 'Cliquer pour écrire au-dessus',
      },
      h('div', {
        className:
          'w-full h-[2px] rounded-full bg-accent-spirit/85 opacity-0 group-hover/ins:opacity-100 transition-opacity pointer-events-none',
      })
    ),
    h(
      'div',
      {
        key: 'ins-bottom',
        contentEditable: false,
        onClick: (e: React.MouseEvent) => {
          e.stopPropagation();
          insertParagraphRelative(editor, getPos, nodeSize, 'after');
        },
        className:
          'group/ins absolute -bottom-1.5 inset-x-0 h-3 z-20 flex items-center cursor-text',
        title: 'Cliquer pour écrire en dessous',
      },
      h('div', {
        className:
          'w-full h-[2px] rounded-full bg-accent-spirit/85 opacity-0 group-hover/ins:opacity-100 transition-opacity pointer-events-none',
      })
    ),
  ];
}

export const VOLET_TOGGLE_ALL_EVENT = 'tiptap:volet-toggle-all';

export function dispatchToggleAllVolets(collapsed: boolean) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(VOLET_TOGGLE_ALL_EVENT, { detail: { collapsed } }));
  }
}

const VoletNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}) => {
  const [collapsed, setCollapsed] = React.useState(false);

  React.useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ collapsed: boolean }>;
      if (typeof custom.detail?.collapsed === 'boolean') {
        setCollapsed(custom.detail.collapsed);
      }
    };
    window.addEventListener(VOLET_TOGGLE_ALL_EVENT, handler);
    return () => window.removeEventListener(VOLET_TOGGLE_ALL_EVENT, handler);
  }, []);

  const toggleCollapsed = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setCollapsed((prev) => !prev);
  };

  return h(
    NodeViewWrapper,
    {
      className:
        'tiptap-volet-node group/volet relative my-2 rounded-lg border border-accent-spirit/30 hover:border-accent-spirit/55 bg-rift-900/40 transition-colors',
    },
    ...renderHoverInsertionLines(editor, getPos, node.nodeSize),
    h(
      'div',
      {
        className: `flex items-center justify-between gap-2 px-3 py-2 bg-rift-950/70 ${
          collapsed ? 'rounded-lg' : 'border-b border-accent-spirit/20 rounded-t-lg'
        }`,
        contentEditable: false,
      },
      h(
        'div',
        { className: 'flex items-center gap-2 flex-1 min-w-0' },
        h(
          'button',
          {
            type: 'button',
            onClick: toggleCollapsed,
            onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
            className:
              'w-5 h-5 flex items-center justify-center rounded text-accent-spirit hover:bg-accent-spirit/15 text-xs shrink-0 transition-colors cursor-pointer',
            title: collapsed ? 'Déplier ce volet' : 'Replier ce volet',
            'aria-expanded': !collapsed,
          },
          collapsed ? '▸' : '▾'
        ),
        h('input', {
          type: 'text',
          value: node.attrs.title || '',
          placeholder: 'Titre du volet...',
          className:
            'flex-1 min-w-0 bg-transparent text-sm font-bold text-accent-spirit placeholder-rift-500 focus:outline-none',
          onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
            updateAttributes({ title: e.target.value }),
          onKeyDown: (e: React.KeyboardEvent) => e.stopPropagation(),
          onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
        }),
        collapsed
          ? h(
              'button',
              {
                type: 'button',
                onClick: toggleCollapsed,
                onMouseDown: (e: React.MouseEvent) => e.stopPropagation(),
                className:
                  'text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-rift-800/80 text-rift-400 hover:text-accent-spirit transition-colors shrink-0',
                title: 'Cliquer pour déplier ce volet',
              },
              'Replié'
            )
          : null
      ),
      h(
        'button',
        {
          type: 'button',
          onClick: () => deleteNode(),
          className:
            'opacity-0 group-hover/volet:opacity-100 text-[11px] px-1.5 py-0.5 rounded text-rift-400 hover:text-red-400 hover:bg-red-500/10 transition-all shrink-0',
          title: 'Supprimer ce volet',
        },
        '✕'
      )
    ),
    h(NodeViewContent, {
      className: collapsed ? 'tiptap-volet-content hidden' : 'tiptap-volet-content px-3 py-2',
    })
  );
};

export const VoletBlock = Node.create({
  name: 'voletBlock',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      title: {
        default: 'Titre du volet',
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-tiptap-volet]',
        getAttrs: (element) => ({
          title: (element as HTMLElement).getAttribute('data-tiptap-volet') || 'Titre du volet',
        }),
      },
      {
        tag: 'details.article-volet',
        getAttrs: (element) => ({
          title:
            (element as HTMLElement).querySelector('.volet-summary')?.textContent?.trim() ||
            'Titre du volet',
        }),
        contentElement: (element) =>
          ((element as HTMLElement).querySelector('.volet-content') as HTMLElement) || element,
      },
    ];
  },

  renderHTML({ node }) {
    return [
      'div',
      {
        'data-tiptap-volet': node.attrs.title || 'Titre du volet',
        class: 'tiptap-volet',
      },
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(VoletNodeView);
  },

  addCommands() {
    return {
      insertVoletBlock:
        (title = 'Titre du volet') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { title },
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contenu du volet...' }] }],
          }),
    };
  },
});

const SpoilerNodeView: React.FC<NodeViewProps> = ({ node, editor, getPos, deleteNode }) => {
  return h(
    NodeViewWrapper,
    {
      className:
        'tiptap-spoiler-node group/spoiler relative my-2 rounded-lg border border-dashed border-amber-400/35 hover:border-amber-400/60 bg-amber-500/[0.03] transition-colors',
    },
    ...renderHoverInsertionLines(editor, getPos, node.nodeSize),
    h(
      'div',
      {
        className:
          'flex items-center justify-between gap-2 px-3 py-1 bg-amber-500/10 border-b border-amber-400/15 rounded-t-lg',
        contentEditable: false,
      },
      h(
        'span',
        { className: 'text-[10px] font-semibold uppercase tracking-wider text-amber-300/85' },
        'Spoiler'
      ),
      h(
        'button',
        {
          type: 'button',
          onClick: () => deleteNode(),
          className:
            'opacity-0 group-hover/spoiler:opacity-100 text-[11px] px-1.5 py-0.5 rounded text-rift-400 hover:text-red-400 hover:bg-red-500/10 transition-all',
          title: 'Supprimer ce spoiler',
        },
        '✕'
      )
    ),
    h(NodeViewContent, { className: 'tiptap-spoiler-content px-3 py-2' })
  );
};

export const SpoilerBlock = Node.create({
  name: 'spoilerBlock',
  group: 'block',
  content: 'block+',
  defining: true,

  parseHTML() {
    return [
      { tag: 'div[data-tiptap-spoiler]' },
      {
        tag: 'div.article-spoiler',
        contentElement: (element) =>
          ((element as HTMLElement).querySelector('.spoiler-content') as HTMLElement) || element,
      },
    ];
  },

  renderHTML() {
    return ['div', { 'data-tiptap-spoiler': 'true', class: 'tiptap-spoiler' }, 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SpoilerNodeView);
  },

  addCommands() {
    return {
      insertSpoilerBlock:
        () =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Contenu caché...' }] }],
          }),
    };
  },
});

const YoutubeNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}) => {
  const videoId = String(node.attrs.videoId || '');
  const thumbUrl = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

  const handleEdit = () => {
    const input = window.prompt('Nouvelle URL ou ID YouTube :', videoId);
    if (!input) return;
    const nextId = extractYoutubeId(input);
    if (!nextId) {
      window.alert('URL ou ID YouTube invalide.');
      return;
    }
    updateAttributes({ videoId: nextId });
  };

  return h(
    NodeViewWrapper,
    {
      className:
        'tiptap-youtube-node group/yt relative my-2 rounded-xl border border-rift-700/50 hover:border-red-500/50 bg-black overflow-visible select-none transition-colors',
      contentEditable: false,
    },
    ...renderHoverInsertionLines(editor, getPos, node.nodeSize),
    h(
      'div',
      {
        className:
          'opacity-0 group-hover/yt:opacity-100 absolute top-2 right-2 z-20 flex items-center gap-1 bg-rift-950/90 border border-rift-700/70 rounded-lg p-1 shadow-lg transition-opacity',
      },
      h(
        'button',
        {
          type: 'button',
          onClick: handleEdit,
          className: 'px-2 py-0.5 rounded hover:bg-rift-800 text-rift-200 text-[10px] font-semibold',
        },
        'URL'
      ),
      h(
        'button',
        {
          type: 'button',
          onClick: () => deleteNode(),
          className: 'px-1.5 py-0.5 rounded text-red-400 hover:bg-red-500/20 text-[10px]',
          title: 'Supprimer',
        },
        '✕'
      )
    ),
    h(
      'div',
      { className: 'relative aspect-video bg-black flex items-center justify-center rounded-xl overflow-hidden' },
      h('img', {
        src: thumbUrl,
        alt: 'YouTube Preview',
        className: 'w-full h-full object-cover opacity-90',
      }),
      h(
        'div',
        {
          className:
            'absolute w-14 h-10 rounded-xl bg-red-600/95 flex items-center justify-center text-white shadow-xl pointer-events-none',
        },
        '▶'
      )
    )
  );
};

export const YoutubeBlock = Node.create({
  name: 'youtubeBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      videoId: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-tiptap-youtube]',
        getAttrs: (element) => ({
          videoId: (element as HTMLElement).getAttribute('data-tiptap-youtube') || '',
        }),
      },
      {
        tag: 'div.youtube-embed',
        getAttrs: (element) => ({
          videoId:
            (element as HTMLElement)
              .querySelector('[data-video-id]')
              ?.getAttribute('data-video-id') || '',
        }),
      },
    ];
  },

  renderHTML({ node }) {
    return ['div', { 'data-tiptap-youtube': node.attrs.videoId || '' }, ''];
  },

  addNodeView() {
    return ReactNodeViewRenderer(YoutubeNodeView);
  },

  addCommands() {
    return {
      insertYoutubeBlock:
        (input: string) =>
        ({ commands }) => {
          const videoId = extractYoutubeId(input);
          if (!videoId) return false;
          return commands.insertContent({ type: this.name, attrs: { videoId } });
        },
    };
  },
});

const VideoNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}) => {
  const src = String(node.attrs.src || '');

  const handleEdit = () => {
    const nextUrl = window.prompt('Nouvelle URL de la vidéo (mp4, webm...) :', src);
    if (!nextUrl?.trim()) return;
    updateAttributes({ src: nextUrl.trim() });
  };

  return h(
    NodeViewWrapper,
    {
      className:
        'tiptap-video-node group/vid relative my-2 rounded-xl border border-rift-700/50 hover:border-sky-500/50 bg-black overflow-visible select-none transition-colors',
      contentEditable: false,
    },
    ...renderHoverInsertionLines(editor, getPos, node.nodeSize),
    h(
      'div',
      {
        className:
          'opacity-0 group-hover/vid:opacity-100 absolute top-2 right-2 z-20 flex items-center gap-1 bg-rift-950/90 border border-rift-700/70 rounded-lg p-1 shadow-lg transition-opacity',
      },
      h(
        'button',
        {
          type: 'button',
          onClick: handleEdit,
          className: 'px-2 py-0.5 rounded hover:bg-rift-800 text-rift-200 text-[10px] font-semibold',
        },
        'URL'
      ),
      h(
        'button',
        {
          type: 'button',
          onClick: () => deleteNode(),
          className: 'px-1.5 py-0.5 rounded text-red-400 hover:bg-red-500/20 text-[10px]',
          title: 'Supprimer',
        },
        '✕'
      )
    ),
    h(
      'video',
      {
        autoPlay: true,
        loop: true,
        muted: true,
        playsInline: true,
        className: 'w-full max-h-[380px] object-contain bg-black rounded-xl',
      },
      h('source', { src, type: 'video/mp4' })
    )
  );
};

export const VideoBlock = Node.create({
  name: 'videoBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      src: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-tiptap-video]',
        getAttrs: (element) => ({
          src: (element as HTMLElement).getAttribute('data-tiptap-video') || '',
        }),
      },
      {
        tag: 'div.video-container',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          const src =
            el.querySelector('source')?.getAttribute('src') ||
            el.querySelector('video')?.getAttribute('src') ||
            '';
          return src ? { src } : false;
        },
      },
    ];
  },

  renderHTML({ node }) {
    return ['div', { 'data-tiptap-video': node.attrs.src || '' }, ''];
  },

  addNodeView() {
    return ReactNodeViewRenderer(VideoNodeView);
  },

  addCommands() {
    return {
      insertVideoBlock:
        (src: string) =>
        ({ commands }) => {
          const clean = (src || '').trim();
          if (!clean) return false;
          return commands.insertContent({ type: this.name, attrs: { src: clean } });
        },
    };
  },
});

export const LayoutColumn = Node.create({
  name: 'layoutColumn',
  content: 'block+',
  isolating: true,

  parseHTML() {
    return [
      { tag: 'div.article-layout-col' },
      {
        tag: 'div',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          return el.parentElement?.style?.display === 'flex' ? {} : false;
        },
      },
    ];
  },

  renderHTML() {
    return ['div', { class: 'article-layout-col', style: 'flex: 1; min-width: 240px;' }, 0];
  },
});

const LAYOUT_LABELS: Record<LayoutVariant, string> = {
  left: 'Bloc 2 colonnes (Gauche ↔ Droite)',
  right: 'Bloc 2 colonnes inversé',
  dual: '2 Colonnes côte à côte',
  triple: '3 Colonnes côte à côte',
};

const LayoutSectionNodeView: React.FC<NodeViewProps> = ({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}) => {
  const variant = (node.attrs.variant || 'left') as LayoutVariant;
  const isTwoCol = variant !== 'triple';

  const toggleDirection = () => {
    updateAttributes({ variant: variant === 'right' ? 'left' : 'right' });
  };

  return h(
    NodeViewWrapper,
    {
      className:
        'tiptap-layout-node group/layout relative my-1.5 rounded-lg border border-transparent hover:border-rift-700/50 transition-colors',
    },
    ...renderHoverInsertionLines(editor, getPos, node.nodeSize),
    h(
      'div',
      {
        className:
          'opacity-0 group-hover/layout:opacity-100 absolute top-1 right-1 z-20 flex items-center gap-1 bg-rift-950/90 border border-rift-700/70 rounded-md px-1 py-0.5 text-[10px] text-rift-400 shadow-lg select-none transition-opacity',
        contentEditable: false,
      },
      isTwoCol &&
        h(
          'button',
          {
            type: 'button',
            onClick: toggleDirection,
            className: 'px-1.5 py-0.5 rounded hover:bg-rift-800 text-rift-200 transition-colors',
            title: 'Inverser gauche / droite',
          },
          '⇄'
        ),
      h(
        'button',
        {
          type: 'button',
          onClick: () => deleteNode(),
          className: 'px-1.5 py-0.5 rounded text-rift-400 hover:text-red-400 hover:bg-red-500/15',
          title: 'Supprimer ce bloc colonnes',
        },
        '✕'
      )
    ),
    h(NodeViewContent, {
      className: `tiptap-layout-grid tiptap-layout-${variant} p-1`,
    })
  );
};

export const LayoutSection = Node.create({
  name: 'layoutSection',
  group: 'block',
  content: 'layoutColumn{2,3}',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'left' as LayoutVariant,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div.article-layout',
        getAttrs: (element) => {
          const cls = (element as HTMLElement).className;
          if (cls.includes('article-layout-triple')) return { variant: 'triple' };
          if (cls.includes('article-layout-right')) return { variant: 'right' };
          if (cls.includes('article-layout-dual')) return { variant: 'dual' };
          return { variant: 'left' };
        },
      },
      {
        tag: 'div[style*="display: flex"]',
        getAttrs: (element) => {
          const el = element as HTMLElement;
          const childDivs = Array.from(el.children).filter((c) => c.tagName === 'DIV');
          if (childDivs.length === 3) return { variant: 'triple' };
          if (childDivs.length !== 2) return false;
          if (el.style.flexDirection === 'row-reverse') return { variant: 'right' };
          return { variant: 'left' };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const variant = (node.attrs.variant || 'left') as LayoutVariant;
    const gap = variant === 'triple' ? '1rem' : variant === 'dual' ? '1.5rem' : '2rem';
    const flexDir = variant === 'right' ? ' flex-direction: row-reverse;' : '';
    return [
      'div',
      {
        class: `article-layout article-layout-${variant}`,
        style: `display: flex; align-items: center; gap: ${gap}; margin: 1rem 0; flex-wrap: wrap;${flexDir}`,
      },
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(LayoutSectionNodeView);
  },

  addCommands() {
    return {
      insertLayoutSection:
        (variant: LayoutVariant) =>
        ({ commands }) => {
          const colCount = variant === 'triple' ? 3 : 2;
          const columns = Array.from({ length: colCount }, (_, idx) => {
            if ((variant === 'left' || variant === 'right') && idx === 0) {
              return {
                type: 'layoutColumn',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'text', text: 'Collez ou uploadez une image ici...' }],
                  },
                ],
              };
            }
            return {
              type: 'layoutColumn',
              content: [
                {
                  type: 'paragraph',
                  content: [
                    {
                      type: 'text',
                      text:
                        variant === 'left' || variant === 'right'
                          ? 'Texte de présentation ici...'
                          : `Colonne ${idx + 1}...`,
                    },
                  ],
                },
              ],
            };
          });
          return commands.insertContent({
            type: this.name,
            attrs: { variant },
            content: columns,
          });
        },
    };
  },
});

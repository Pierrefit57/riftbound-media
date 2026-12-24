import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import TextStyle from '@tiptap/extension-text-style';
import { marked } from 'marked';
import { parseShortcodes } from '../../lib/shortcodes';
import { uploadArticleImage } from '../../lib/uploadImage';
import {
  ArticleImage,
  EnergyIcon,
  KeywordBadge,
  LayoutColumn,
  LayoutSection,
  SpoilerBlock,
  TcgIcon,
  TextStyleColorAndSize,
  TrailingNode,
  VideoBlock,
  VoletBlock,
  YoutubeBlock,
  dispatchToggleAllVolets,
  extractYoutubeId,
  type BadgeColor,
} from './tiptapExtensions';

export interface AvailableIcon {
  name: string;
  filename: string;
}

interface RichTextEditorProps {
  textareaId: string;
  initialValue?: string;
  placeholder?: string;
  availableIcons: AvailableIcon[];
  required?: boolean;
}

const PRESET_COLORS = [
  { color: '#ffffff', title: 'Blanc' },
  { color: '#a3a3a3', title: 'Gris' },
  { color: '#ef4444', title: 'Rouge' },
  { color: '#f97316', title: 'Orange' },
  { color: '#f59e0b', title: 'Ambre' },
  { color: '#eab308', title: 'Jaune' },
  { color: '#22c55e', title: 'Vert' },
  { color: '#06b6d4', title: 'Cyan' },
  { color: '#3b82f6', title: 'Bleu' },
  { color: '#8b5cf6', title: 'Violet' },
  { color: '#d946ef', title: 'Fuchsia' },
  { color: '#f43f5e', title: 'Rose' },
  { color: '#ff6b35', title: 'Rift Forge' },
  { color: '#E9870F', title: 'Rift Spirit' },
  { color: '#0ea5e9', title: 'Rift Cyan' },
];

const FONT_SIZES = [14, 16, 18, 20, 24, 28, 32, 40];

/**
 * Converts legacy Markdown + shortcodes OR Tiptap HTML into clean HTML
 * ready for ProseMirror parsing.
 */
export function convertContentToHtml(raw: string): string {
  if (!raw || !raw.trim()) return '';

  const normalized = raw.replace(/\r\n/g, '\n');
  const hasLegacyShortcodes =
    /\[(energy:|icon:|volet:|spoiler|youtube:|video:|layout-|image-center|badge:|quote|align-|size:|color:|u\]|clear\])/i.test(
      normalized
    );
  const looksLikePureHtml =
    !hasLegacyShortcodes &&
    /^\s*</.test(normalized) &&
    !/\*\*[^*]+\*\*/.test(normalized) &&
    !/^#{1,6}\s/m.test(normalized);

  const unwrapImageParagraphs = (htmlStr: string) =>
    htmlStr.replace(/<p>\s*(<img\b(?![^>]*class="[^"]*icon-tcg)[^>]*>)\s*<\/p>/gi, '$1');

  if (looksLikePureHtml) {
    return unwrapImageParagraphs(normalized);
  }

  let processed = normalized.replace(/\n{3,}/g, (match) => {
    const count = match.length - 2;
    return `\n\n<div class="spacer" style="height: ${count * 1.5}rem" aria-hidden="true"></div>\n\n`;
  });

  processed = processed
    .replace(/(<div[^>]*>)\n(?!\n)/g, '$1\n\n')
    .replace(/(?<!\n)\n(<\/div>)/g, '\n\n$1');

  processed = parseShortcodes(processed);

  let html = marked.parse(processed, { breaks: true, gfm: true, async: false }) as string;

  html = html.replace(
    /\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(?<!\*)\*(?!\*)([^*]+)(?<!\*)\*(?!\*)/g, '<em>$1</em>');
  html = html.replace(/\[u\]([\s\S]*?)\[\/u\]/g, '<u>$1</u>');

  return unwrapImageParagraphs(html);
}

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  textareaId,
  initialValue = '',
  placeholder = 'Rédigez votre article ici...',
  availableIcons,
  required = false,
}) => {
  const [mode, setMode] = useState<'visual' | 'code'>('visual');
  const [compactImages, setCompactImages] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [, setSelectionTick] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isInternalSyncRef = useRef(false);
  const modeRef = useRef<'visual' | 'code'>('visual');
  const editorRef = useRef<ReturnType<typeof useEditor>>(null);
  modeRef.current = mode;

  const getTextarea = useCallback(
    () => document.getElementById(textareaId) as HTMLTextAreaElement | null,
    [textareaId]
  );

  const syncToTextarea = useCallback(
    (html: string) => {
      const ta = getTextarea();
      if (!ta) return;
      isInternalSyncRef.current = true;
      ta.value = html;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      isInternalSyncRef.current = false;
    },
    [getTextarea]
  );

  const handleImageFileUpload = useCallback(
    async (file: File, editorInstance: ReturnType<typeof useEditor>, insertPos?: number) => {
      if (!editorInstance) return;
      setUploadError(null);
      setUploading(true);
      const res = await uploadArticleImage(file);
      setUploading(false);

      if (res.error || !res.url) {
        setUploadError(res.error || "Erreur lors de l'envoi de l'image.");
        return;
      }

      if (typeof insertPos === 'number') {
        editorInstance
          .chain()
          .focus()
          .insertContentAt(insertPos, { type: 'image', attrs: { src: res.url } })
          .run();
      } else {
        editorInstance.chain().focus().setImage({ src: res.url }).run();
      }
    },
    []
  );

  const initialHtml = React.useMemo(() => {
    const ta = typeof document !== 'undefined' ? getTextarea() : null;
    const source = ta?.value || initialValue || '';
    return convertContentToHtml(source);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          target: '_blank',
          rel: 'noopener noreferrer',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      TextStyle,
      TextStyleColorAndSize,
      KeywordBadge,
      EnergyIcon,
      TcgIcon,
      ArticleImage.configure({
        inline: false,
        allowBase64: false,
      }),
      VoletBlock,
      SpoilerBlock,
      YoutubeBlock,
      VideoBlock,
      LayoutColumn,
      LayoutSection,
      TrailingNode,
    ],
    content: initialHtml,
    editorProps: {
      attributes: {
        class:
          'article-editor-prosemirror prose prose-invert prose-orange max-w-none focus:outline-none min-h-[480px] px-5 py-4',
        spellcheck: 'true',
        lang: 'fr',
        'data-placeholder': placeholder,
      },
      handlePaste: (_view, event) => {
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              event.preventDefault();
              void handleImageFileUpload(file, editorRef.current);
              return true;
            }
          }
        }
        return false;
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const files = event.dataTransfer?.files;
        if (!files || files.length === 0) return false;
        const imageFile = Array.from(files).find((f) => f.type.startsWith('image/'));
        if (!imageFile) return false;
        event.preventDefault();
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
        void handleImageFileUpload(imageFile, editorRef.current, coords?.pos);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (modeRef.current !== 'visual') return;
      setValidationError(null);
      syncToTextarea(ed.getHTML());
    },
    onSelectionUpdate: () => {
      setSelectionTick((t) => t + 1);
    },
  });

  editorRef.current = editor;

  // Sync on mount and listen to external textarea updates (e.g. draft restore)
  useEffect(() => {
    const ta = getTextarea();
    if (!ta || !editor) return;

    // Ensure initial preview & textarea are synced once editor mounts
    if (ta.value.trim() && modeRef.current === 'visual') {
      const converted = convertContentToHtml(ta.value);
      if (converted && editor.isEmpty) {
        editor.commands.setContent(converted, false);
      }
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    const onExternalInput = () => {
      if (isInternalSyncRef.current || modeRef.current !== 'visual') return;
      const html = convertContentToHtml(ta.value);
      editor.commands.setContent(html, false);
    };

    ta.addEventListener('input', onExternalInput);
    return () => {
      ta.removeEventListener('input', onExternalInput);
    };
  }, [editor, getTextarea]);

  // Form submit validation when textarea is hidden
  useEffect(() => {
    const ta = getTextarea();
    const form = ta?.closest('form');
    if (!form || !ta || !editor) return;

    const onSubmit = (e: Event) => {
      if (modeRef.current === 'visual') {
        isInternalSyncRef.current = true;
        ta.value = editor.getHTML();
        isInternalSyncRef.current = false;
      }

      if (required) {
        const html = ta.value || '';
        const hasMediaOrBlock =
          /<(img|video|iframe)\b/i.test(html) || /data-tiptap-/i.test(html);
        const textOnly = editor.getText().trim();
        const isEmpty =
          modeRef.current === 'visual' ? !textOnly && !hasMediaOrBlock : !html.trim();

        if (isEmpty) {
          e.preventDefault();
          setValidationError('Le contenu de l’article ne peut pas être vide.');
          if (modeRef.current === 'visual') {
            editor.commands.focus();
          } else {
            ta.focus();
          }
        }
      }
    };

    form.addEventListener('submit', onSubmit);
    return () => {
      form.removeEventListener('submit', onSubmit);
    };
  }, [editor, getTextarea, required]);

  const switchMode = (nextMode: 'visual' | 'code') => {
    if (nextMode === mode || !editor) return;
    const ta = getTextarea();
    if (!ta) return;

    if (nextMode === 'code') {
      isInternalSyncRef.current = true;
      ta.value = editor.getHTML();
      isInternalSyncRef.current = false;
      ta.classList.remove('hidden');
      setMode('code');
    } else {
      ta.classList.add('hidden');
      const html = convertContentToHtml(ta.value);
      editor.commands.setContent(html, false);
      syncToTextarea(editor.getHTML());
      setMode('visual');
    }
  };

  if (!editor) {
    return (
      <div className="border border-rift-700/50 rounded-lg bg-rift-950 min-h-[520px] flex items-center justify-center text-sm text-rift-500">
        Chargement de l'éditeur visuel...
      </div>
    );
  }

  const currentHeading = editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
      ? 'h3'
      : 'p';

  const currentFontSize = (editor.getAttributes('textStyle')?.fontSize as string) || '';
  const isImageSelected = editor.isActive('image');
  const selectedImgAttrs = editor.getAttributes('image') as {
    width?: string | null;
    align?: string | null;
    alt?: string | null;
  };

  const handleSetLink = () => {
    const prevUrl = (editor.getAttributes('link').href as string) || '';
    const url = window.prompt('URL du lien (laisser vide pour retirer le lien) :', prevUrl);
    if (url === null) return;
    if (url.trim() === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }
    editor
      .chain()
      .focus()
      .extendMarkRange('link')
      .setLink({ href: url.trim(), target: '_blank' })
      .run();
  };

  const [allVoletsCollapsed, setAllVoletsCollapsed] = useState(false);

  const handleToggleAllVolets = () => {
    const next = !allVoletsCollapsed;
    setAllVoletsCollapsed(next);
    dispatchToggleAllVolets(next);
  };

  const handleInsertVolet = () => {
    const title = window.prompt('Titre du volet rétractable :', 'Titre du volet');
    if (title === null) return;
    editor.chain().focus().insertVoletBlock(title.trim() || 'Titre du volet').run();
  };

  const handleInsertYoutube = () => {
    const url = window.prompt('URL ou ID de la vidéo YouTube :', '');
    if (!url) return;
    if (!extractYoutubeId(url)) {
      window.alert('URL ou ID YouTube invalide.');
      return;
    }
    editor.chain().focus().insertYoutubeBlock(url).run();
  };

  const handleInsertVideo = () => {
    const url = window.prompt('URL de la vidéo ou du GIF (mp4, webm...) :', '');
    if (!url?.trim()) return;
    editor.chain().focus().insertVideoBlock(url.trim()).run();
  };

  const tbBtn = (active: boolean) =>
    `p-1.5 rounded transition-colors ${
      active
        ? 'bg-accent-spirit/20 text-accent-spirit'
        : 'text-rift-400 hover:bg-rift-800 hover:text-accent-spirit'
    }`;

  return (
    <div className="rich-text-editor-shell">
      {/* Toolbar */}
      <div className="sticky top-0 z-30 border border-rift-700/50 rounded-t-lg bg-rift-900/95 backdrop-blur-md">
        {/* Row 1: Text & Structure */}
        <div className="flex flex-wrap items-center gap-1 p-2 border-b border-rift-800/70">
          {mode === 'visual' ? (
            <>
              <button
                type="button"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className="p-1.5 rounded text-rift-400 hover:bg-rift-800 hover:text-rift-100 disabled:opacity-30 transition-colors"
                title="Annuler (Ctrl+Z)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a5 5 0 015 5v2M3 10l4-4M3 10l4 4" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className="p-1.5 rounded text-rift-400 hover:bg-rift-800 hover:text-rift-100 disabled:opacity-30 transition-colors"
                title="Rétablir (Ctrl+Y)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M21 10H11a5 5 0 00-5 5v2M21 10l-4-4M21 10l-4 4" />
                </svg>
              </button>

              <div className="w-px h-4 bg-rift-800 mx-1" />

              {/* Heading Selector */}
              <select
                value={currentHeading}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'p') editor.chain().focus().setParagraph().run();
                  else if (val === 'h2') editor.chain().focus().toggleHeading({ level: 2 }).run();
                  else if (val === 'h3') editor.chain().focus().toggleHeading({ level: 3 }).run();
                }}
                className="h-7 text-xs bg-rift-950 border border-rift-700 text-rift-200 rounded px-2 focus:outline-none focus:border-accent-spirit"
                title="Style de bloc"
              >
                <option value="p">Paragraphe</option>
                <option value="h2">Titre (H2)</option>
                <option value="h3">Sous-titre (H3)</option>
              </select>

              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={tbBtn(editor.isActive('bold'))}
                title="Gras (Ctrl+B)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 12h8a4 4 0 100-8H6v8zm0 0h8a4 4 0 110 8H6v-8z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={tbBtn(editor.isActive('italic'))}
                title="Italique (Ctrl+I)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 4h-4l-4 16h4" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleUnderline().run()}
                className={tbBtn(editor.isActive('underline'))}
                title="Souligné (Ctrl+U)"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 3v7a6 6 0 006 6 6 6 0 006-6V3M4 21h16" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleStrike().run()}
                className={tbBtn(editor.isActive('strike'))}
                title="Barré"
              >
                <span className="text-xs font-bold line-through px-0.5">S</span>
              </button>

              <div className="w-px h-4 bg-rift-800 mx-1" />

              {/* Font Size */}
              <select
                value={currentFontSize}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) editor.chain().focus().unsetFontSize().run();
                  else editor.chain().focus().setFontSize(val).run();
                }}
                className="h-7 text-xs bg-rift-950 border border-rift-700 text-rift-300 rounded px-1.5"
                title="Taille du texte"
              >
                <option value="">Taille</option>
                {FONT_SIZES.map((sz) => (
                  <option key={sz} value={`${sz}px`}>
                    {sz}px
                  </option>
                ))}
              </select>

              {/* Text Color */}
              <div className="relative group">
                <button
                  type="button"
                  className="flex items-center gap-1 px-2 py-1.5 rounded hover:bg-rift-800 text-rift-400 hover:text-accent-spirit transition-colors text-xs font-bold"
                  title="Couleur du texte"
                >
                  <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                  </svg>
                  <svg className="w-3 h-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                <div className="absolute left-0 top-full mt-1 w-48 bg-rift-900 border border-rift-700 rounded-md shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 p-2 grid grid-cols-5 gap-1.5">
                  {PRESET_COLORS.map((item) => (
                    <button
                      key={item.color}
                      type="button"
                      onClick={() => editor.chain().focus().setTextColor(item.color).run()}
                      className="w-6 h-6 rounded-full border border-rift-800 hover:scale-110 transition-transform shadow-inner flex-shrink-0"
                      style={{ backgroundColor: item.color }}
                      title={item.title}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => editor.chain().focus().unsetTextColor().run()}
                    className="col-span-5 mt-1 py-1 text-[10px] text-rift-300 hover:text-white bg-rift-800 rounded"
                  >
                    Couleur par défaut
                  </button>
                </div>
              </div>

              <div className="w-px h-4 bg-rift-800 mx-1" />

              {/* Align */}
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('left').run()}
                className={tbBtn(editor.isActive({ textAlign: 'left' }))}
                title="Aligner à gauche"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h16" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('center').run()}
                className={tbBtn(editor.isActive({ textAlign: 'center' }))}
                title="Centrer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M7 12h10M4 18h16" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setTextAlign('right').run()}
                className={tbBtn(editor.isActive({ textAlign: 'right' }))}
                title="Aligner à droite"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M10 12h10M4 18h16" />
                </svg>
              </button>

              <div className="w-px h-4 bg-rift-800 mx-1" />

              {/* Lists, Quote, Link, HR */}
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={tbBtn(editor.isActive('bulletList'))}
                title="Liste à puces"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleOrderedList().run()}
                className={tbBtn(editor.isActive('orderedList'))}
                title="Liste numérotée"
              >
                <span className="text-[11px] font-bold px-0.5">1.</span>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBlockquote().run()}
                className={tbBtn(editor.isActive('blockquote'))}
                title="Citation"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                </svg>
              </button>
              <button
                type="button"
                onClick={handleSetLink}
                className={tbBtn(editor.isActive('link'))}
                title="Lien"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().setHorizontalRule().run()}
                className={tbBtn(false)}
                title="Ligne séparatrice"
              >
                <span className="text-xs font-bold px-0.5">—</span>
              </button>
            </>
          ) : (
            <span className="text-xs text-rift-400 px-2 py-1">
              Mode Code (HTML / Markdown brut — basculez vers Visuel pour éditer graphiquement)
            </span>
          )}

          {/* Compact Images Toggle + Mode Switcher */}
          <div className="ml-auto flex items-center gap-2">
            {mode === 'visual' && (
              <button
                type="button"
                onClick={() => setCompactImages((v) => !v)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                  compactImages
                    ? 'bg-rift-800/90 text-accent-spirit border-accent-spirit/40'
                    : 'bg-rift-950 text-rift-400 border-rift-800 hover:text-rift-200'
                }`}
                title="Réduire la hauteur des images pendant la rédaction pour voir plus de texte"
              >
                {compactImages ? 'Images compactes' : 'Images taille réelle'}
              </button>
            )}
            <div className="flex items-center bg-rift-950 border border-rift-800 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => switchMode('visual')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  mode === 'visual'
                    ? 'bg-accent-spirit/20 text-accent-spirit'
                    : 'text-rift-400 hover:text-rift-200'
                }`}
              >
                Visuel
              </button>
              <button
                type="button"
                onClick={() => switchMode('code')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                  mode === 'code'
                    ? 'bg-accent-spirit/20 text-accent-spirit'
                    : 'text-rift-400 hover:text-rift-200'
                }`}
              >
                Code
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Riftbound Blocks, TCG Icons, Badges & Media */}
        {mode === 'visual' && (
          <div className="flex flex-wrap items-center gap-1.5 p-2">
            {/* Layouts */}
            <button
              type="button"
              onClick={() => editor.chain().focus().insertLayoutSection('left').run()}
              className={tbBtn(false)}
              title="Section Image Gauche + Texte"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="6" width="8" height="12" rx="1" strokeDasharray="2 2" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M14 8h6M14 12h6M14 16h6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().insertLayoutSection('right').run()}
              className={tbBtn(false)}
              title="Section Image Droite + Texte"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <rect x="13" y="6" width="8" height="12" rx="1" strokeDasharray="2 2" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 8h6M4 12h6M4 16h6" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().insertLayoutSection('dual').run()}
              className={tbBtn(false)}
              title="2 Colonnes côte à côte"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="6" width="8" height="12" rx="1" strokeDasharray="2 2" />
                <rect x="14" y="6" width="8" height="12" rx="1" strokeDasharray="2 2" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().insertLayoutSection('triple').run()}
              className={tbBtn(false)}
              title="3 Colonnes côte à côte"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <rect x="1" y="6" width="6" height="12" rx="1" strokeDasharray="2 2" />
                <rect x="9" y="6" width="6" height="12" rx="1" strokeDasharray="2 2" />
                <rect x="17" y="6" width="6" height="12" rx="1" strokeDasharray="2 2" />
              </svg>
            </button>

            <div className="w-px h-4 bg-rift-800 mx-0.5" />

            {/* Volet & Spoiler */}
            <button
              type="button"
              onClick={handleInsertVolet}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-rift-800/70 hover:bg-rift-800 text-rift-200 hover:text-accent-spirit transition-colors"
              title="Volet rétractable"
            >
              ▾ Volet
            </button>
            <button
              type="button"
              onClick={handleToggleAllVolets}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-rift-800/70 hover:bg-rift-800 text-rift-300 hover:text-accent-spirit transition-colors"
              title={allVoletsCollapsed ? 'Déplier tous les volets' : 'Replier tous les volets'}
            >
              {allVoletsCollapsed ? '▾ Tout déplier' : '▸ Tout plier'}
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().insertSpoilerBlock().run()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold bg-rift-800/70 hover:bg-rift-800 text-rift-200 hover:text-amber-300 transition-colors"
              title="Bloc Spoiler"
            >
              👁 Spoiler
            </button>

            <div className="w-px h-4 bg-rift-800 mx-0.5" />

            {/* TCG Icons */}
            <div className="relative group">
              <button
                type="button"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-rift-800 text-rift-300 hover:text-accent-spirit transition-colors text-xs font-bold"
                title="Insérer une icône TCG"
              >
                ICÔNES
                <svg className="w-3 h-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div className="absolute left-0 top-full mt-1 w-48 max-h-72 overflow-y-auto bg-rift-900 border border-rift-700 rounded-md shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 py-1">
                {availableIcons.length === 0 && (
                  <div className="px-3 py-2 text-[10px] text-rift-500 italic">Aucune icône trouvée</div>
                )}
                {availableIcons.map((icon) => (
                  <button
                    key={icon.filename}
                    type="button"
                    onClick={() => editor.chain().focus().insertTcgIcon(icon.filename).run()}
                    className="w-full flex items-center gap-3 px-3 py-1.5 hover:bg-rift-800 text-rift-300 hover:text-rift-50 transition-colors text-left text-xs"
                  >
                    <img src={`/assets/icons/${icon.filename}`} className="w-5 h-5 object-contain" alt="" />
                    <span>{icon.name}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Energy Cost */}
            <div className="relative group">
              <button
                type="button"
                className="flex items-center gap-1 px-2 py-1 rounded hover:bg-rift-800 text-rift-300 hover:text-accent-spirit transition-colors text-[11px] font-bold"
                title="Coût en énergie"
              >
                ENERGY
                <svg className="w-3 h-3 opacity-50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              <div className="absolute left-0 top-full mt-1 w-24 bg-rift-900 border border-rift-700 rounded-md shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 py-1 grid grid-cols-2 gap-1 px-1">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => editor.chain().focus().insertEnergyIcon(String(num)).run()}
                    className="flex items-center justify-center p-1 hover:bg-rift-800 rounded transition-colors"
                  >
                    <div className="w-6 h-6 rounded-full border border-rift-400 flex items-center justify-center text-[10px] font-bold text-rift-200">
                      {num}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Badges */}
            <div className="flex items-center gap-1 px-1">
              {(
                [
                  { color: 'lime', label: 'LIME', cls: 'bg-[#A3CF31] text-black' },
                  { color: 'teal', label: 'TEAL', cls: 'bg-[#006B5F] text-white' },
                  { color: 'magenta', label: 'MAGENTA', cls: 'bg-[#C42761] text-white' },
                  { color: 'gray', label: 'GRAY', cls: 'bg-[#6B7280] text-white' },
                ] as { color: BadgeColor; label: string; cls: string }[]
              ).map((b) => (
                <button
                  key={b.color}
                  type="button"
                  onClick={() => editor.chain().focus().toggleKeywordBadge(b.color).run()}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold hover:scale-105 transition-transform ${b.cls}`}
                  title={`Badge ${b.label}`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="w-px h-4 bg-rift-800 mx-0.5" />

            {/* Media Buttons */}
            <button
              type="button"
              onClick={handleInsertYoutube}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#ff0000] text-white hover:bg-red-600 transition-colors text-[11px] font-bold"
            >
              ▶ YOUTUBE
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-accent-spirit text-rift-950 hover:bg-accent-spirit/90 transition-colors text-[11px] font-bold"
            >
              🖼 IMAGE
            </button>
            <button
              type="button"
              onClick={handleInsertVideo}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#0284c7] text-white hover:bg-[#0369a1] transition-colors text-[11px] font-bold"
            >
              🎬 VIDÉO
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void handleImageFileUpload(file, editor);
                  e.target.value = '';
                }
              }}
            />
          </div>
        )}

        {/* Contextual Selected Image Bar */}
        {mode === 'visual' && isImageSelected && (
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-rift-950/90 border-t border-accent-spirit/30 text-[11px]">
            <span className="text-accent-spirit font-bold uppercase tracking-wider mr-1">
              Image :
            </span>
            {['35%', '50%', '75%', '100%'].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => editor.chain().focus().setImageAttributes({ width: w }).run()}
                className={`px-2 py-0.5 rounded border transition-colors ${
                  selectedImgAttrs.width === w
                    ? 'bg-accent-spirit/20 text-accent-spirit border-accent-spirit/40'
                    : 'bg-rift-900 text-rift-300 border-rift-700 hover:text-white'
                }`}
              >
                {w}
              </button>
            ))}
            <div className="w-px h-3.5 bg-rift-800 mx-1" />
            {(
              [
                { val: 'left', label: 'Gauche' },
                { val: 'center', label: 'Centrer' },
                { val: 'right', label: 'Droite' },
              ] as const
            ).map((a) => (
              <button
                key={a.val}
                type="button"
                onClick={() => editor.chain().focus().setImageAttributes({ align: a.val }).run()}
                className={`px-2 py-0.5 rounded border transition-colors ${
                  selectedImgAttrs.align === a.val
                    ? 'bg-accent-spirit/20 text-accent-spirit border-accent-spirit/40'
                    : 'bg-rift-900 text-rift-300 border-rift-700 hover:text-white'
                }`}
              >
                {a.label}
              </button>
            ))}
            <div className="w-px h-3.5 bg-rift-800 mx-1" />
            <label className="inline-flex items-center gap-1.5 text-rift-400">
              <span className="font-semibold">Alt :</span>
              <input
                type="text"
                value={selectedImgAttrs.alt || ''}
                onChange={(e) => editor.chain().setImageAttributes({ alt: e.target.value }).run()}
                placeholder="Nom de la carte / description..."
                className="w-44 sm:w-56 px-2 py-0.5 rounded bg-rift-900 border border-rift-700 text-rift-100 placeholder-rift-500 focus:border-accent-spirit focus:outline-none text-[11px]"
              />
            </label>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteSelection().run()}
              className="ml-auto px-2 py-0.5 rounded bg-red-500/15 text-red-400 hover:bg-red-500/25 border border-red-500/30"
            >
              Supprimer
            </button>
          </div>
        )}
      </div>

      {/* Visual Editor Area */}
      {mode === 'visual' && (
        <div
          className={`border border-t-0 border-rift-700/50 rounded-b-lg bg-rift-950 min-h-[420px] max-h-[70vh] overflow-y-auto focus-within:border-accent-spirit/50 transition-colors ${
            compactImages ? 'tiptap-compact-images' : ''
          }`}
        >
          <div className="max-w-4xl mx-auto">
            <EditorContent editor={editor} />
          </div>
        </div>
      )}

      {/* Upload / Validation Status */}
      {uploading && (
        <div className="mt-1.5 flex items-center gap-2 text-xs text-accent-spirit">
          <div className="w-3 h-3 border-2 border-accent-spirit/30 border-t-accent-spirit rounded-full animate-spin" />
          Envoi de l'image en cours...
        </div>
      )}
      {uploadError && <p className="mt-1.5 text-xs text-red-400">{uploadError}</p>}
      {validationError && <p className="mt-1.5 text-xs text-red-400">{validationError}</p>}
    </div>
  );
};

export default RichTextEditor;

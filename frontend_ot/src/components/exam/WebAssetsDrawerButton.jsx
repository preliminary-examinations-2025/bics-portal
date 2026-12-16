import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Image as ImageIcon, X } from 'lucide-react';
import { SANDBOX_ASSET_LIST } from '../../utils/sandboxAssets';

const CATEGORY_TABS = [
  { id: 'all', label: 'All (10)' },
  { id: 'general', label: 'General (4)' },
  { id: 'wildlife', label: 'Wildlife (6)' }
];

/**
 * Popover button showing bundled offline image assets available inside the Web Sandbox.
 * Clicking a card copies its filename (or full HTML <img> tag) for use in HTML/CSS/JS.
 */
export const WebAssetsDrawerButton = ({ variant = 'default' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState('all');
  const [copiedKey, setCopiedKey] = useState(null);
  const containerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredAssets =
    category === 'all'
      ? SANDBOX_ASSET_LIST
      : category === 'general'
        ? SANDBOX_ASSET_LIST.filter((asset) => asset.category !== 'wildlife')
        : SANDBOX_ASSET_LIST.filter((asset) => asset.category === category);

  const handleCopy = async (text, key) => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1500);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
  };

  const buttonStyle =
    variant === 'studio'
      ? {
          padding: '4px 10px',
          fontSize: '8.5pt',
          fontWeight: 'bold',
          borderRadius: '4px',
          border: '1px solid #cbd5e1',
          backgroundColor: isOpen ? '#eff6ff' : '#ffffff',
          color: isOpen ? '#1d4ed8' : '#334155',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '5px',
          fontFamily: "'Plus Jakarta Sans', sans-serif"
        }
      : {
          padding: '5px 10px',
          fontSize: '8pt',
          border: isOpen ? '1px solid #2563eb' : '1px solid #cbd5e1',
          borderRadius: '6px',
          backgroundColor: isOpen ? '#eff6ff' : '#ffffff',
          color: isOpen ? '#1d4ed8' : '#334155',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '5px',
          fontWeight: 600,
          fontFamily: "'Plus Jakarta Sans', sans-serif"
        };

  return (
    <div ref={containerRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        title="View Offline Sandbox Image Assets"
        style={buttonStyle}
      >
        <ImageIcon size={variant === 'studio' ? 14 : 12} color={isOpen ? '#2563eb' : '#475569'} />
        <span>Assets</span>
      </button>

      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            width: '390px',
            maxWidth: '90vw',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
            zIndex: 10050,
            overflow: 'hidden',
            fontFamily: "'Plus Jakarta Sans', sans-serif"
          }}
        >
          <div
            style={{
              padding: '10px 12px',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px'
            }}
          >
            <div>
              <div style={{ fontSize: '9pt', fontWeight: 700, color: '#0f172a' }}>
                Offline Sandbox Image Assets
              </div>
              <div style={{ fontSize: '7.5pt', color: '#64748b', marginTop: '1px' }}>
                Use exact filenames in <code style={{ color: '#0369a1' }}>src="..."</code> or CSS <code style={{ color: '#0369a1' }}>url(...)</code>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              title="Close Assets"
              style={{
                border: 'none',
                backgroundColor: 'transparent',
                color: '#64748b',
                cursor: 'pointer',
                padding: '2px',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <X size={15} />
            </button>
          </div>

          <div
            style={{
              padding: '8px 12px',
              borderBottom: '1px solid #f1f5f9',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: '#ffffff'
            }}
          >
            {CATEGORY_TABS.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategory(tab.id)}
                  style={{
                    padding: '3px 9px',
                    fontSize: '7.5pt',
                    fontWeight: 600,
                    borderRadius: '999px',
                    border: active ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                    backgroundColor: active ? '#eff6ff' : '#f8fafc',
                    color: active ? '#1d4ed8' : '#475569',
                    cursor: 'pointer'
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            style={{
              maxHeight: '320px',
              overflowY: 'auto',
              padding: '8px 10px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px'
            }}
          >
            {filteredAssets.map((asset) => {
              const nameKey = `name:${asset.filename}`;
              const tagKey = `tag:${asset.filename}`;
              const isNameCopied = copiedKey === nameKey;
              const isTagCopied = copiedKey === tagKey;
              return (
                <div
                  key={asset.filename}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '6px 8px',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    backgroundColor: '#fcfdff'
                  }}
                >
                  <img
                    src={asset.dataUri}
                    alt={asset.alt}
                    style={{
                      width: '44px',
                      height: '44px',
                      objectFit: 'cover',
                      borderRadius: '4px',
                      border: '1px solid #cbd5e1',
                      flexShrink: 0,
                      backgroundColor: '#f1f5f9'
                    }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '8.5pt',
                        fontWeight: 700,
                        color: '#0f172a',
                        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis'
                      }}
                    >
                      {asset.filename}
                    </div>
                    <div style={{ fontSize: '7.5pt', color: '#64748b', marginTop: '1px' }}>
                      {asset.label} · {asset.dimensions}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => handleCopy(asset.filename, nameKey)}
                      title={`Copy filename: ${asset.filename}`}
                      style={{
                        padding: '3px 7px',
                        fontSize: '7.5pt',
                        fontWeight: 600,
                        borderRadius: '4px',
                        border: isNameCopied ? '1px solid #86efac' : '1px solid #cbd5e1',
                        backgroundColor: isNameCopied ? '#f0fdf4' : '#ffffff',
                        color: isNameCopied ? '#15803d' : '#334155',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px'
                      }}
                    >
                      {isNameCopied ? <Check size={11} /> : <Copy size={11} />}
                      <span>{isNameCopied ? 'Copied' : 'Name'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(`<img src="${asset.filename}" alt="${asset.alt}">`, tagKey)
                      }
                      title="Copy <img> HTML snippet"
                      style={{
                        padding: '3px 7px',
                        fontSize: '7.5pt',
                        fontWeight: 600,
                        borderRadius: '4px',
                        border: isTagCopied ? '1px solid #86efac' : '1px solid #cbd5e1',
                        backgroundColor: isTagCopied ? '#f0fdf4' : '#ffffff',
                        color: isTagCopied ? '#15803d' : '#334155',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px'
                      }}
                    >
                      {isTagCopied ? <Check size={11} /> : <Copy size={11} />}
                      <span>{'<img>'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

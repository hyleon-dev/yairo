import { useEffect, useState } from 'react'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import { NEWS_BASE_URL, type NewsEntry, type UpdateStatus } from '../../../shared/types'
import { isNewsImageUrl } from '../../../shared/links'
import { messages } from '../../../shared/messages'
import { ModalShell } from './Modals'

const m = messages.news

// Dates are plain days. Read as UTC, so they never show a day early west of UTC.
const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' })

// Relative paths in a news file point to other files on the news branch.
function resolveNewsUrl(url: string, key: string): string {
  const safe = defaultUrlTransform(url)
  if (!safe) return ''
  const { href } = new URL(safe, NEWS_BASE_URL)
  // The host of an image sees the IP address of the user.
  return key === 'src' && !isNewsImageUrl(href) ? '' : href
}

const markdownComponents: Components = {
  a: ({ href, children }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault()
        if (href) window.overlayApi.openNewsLink(href)
      }}
    >
      {children}
    </a>
  )
}

// 'latest' only gets a button if the update check found a newer release.
function resolveRelease(entry: NewsEntry, updateStatus: UpdateStatus | null): { version: string; url: string } | null {
  if (entry.updateRelease !== 'latest') return entry.updateRelease ?? null
  if (!updateStatus?.available || !updateStatus.url) return null
  return { version: updateStatus.latestVersion ?? '', url: updateStatus.url }
}

interface Props {
  entries: NewsEntry[]
  // Current read state. entries is a copy taken when the window opened.
  seenIds: ReadonlySet<string>
  updateStatus: UpdateStatus | null
  onSeen: (id: string) => void
  onClose: () => void
}

export function NewsModal({ entries, seenIds, updateStatus, onSeen, onClose }: Props) {
  const [selectedId, setSelectedId] = useState(() => (entries.find((entry) => !entry.seen) ?? entries[0])?.id)
  const selected = entries.find((entry) => entry.id === selectedId) ?? entries[0]
  const showList = entries.length > 1

  useEffect(() => {
    if (selected) onSeen(selected.id)
  }, [selected?.id])

  if (!selected) return null
  const release = resolveRelease(selected, updateStatus)

  return (
    <ModalShell
      title={m.title}
      closeLabel={m.close}
      className={`cc-news${showList ? ' with-list' : ''}`}
      onClose={onClose}
    >
      <div className="cc-news-body">
        {showList && (
          <ul className="cc-news-list" aria-label={m.title}>
            {entries.map((entry) => {
              const unread = !seenIds.has(entry.id) && entry.id !== selected.id
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    className={`cc-news-item${entry.id === selected.id ? ' selected' : ''}${unread ? ' unread' : ''}`}
                    aria-current={entry.id === selected.id}
                    onClick={() => setSelectedId(entry.id)}
                  >
                    <span className="cc-news-item-title">
                      {unread && <span className="cc-news-dot" aria-label={m.unread} />}
                      {entry.title}
                    </span>
                    <time className="cc-news-item-date" dateTime={entry.date}>
                      {dateFormat.format(new Date(entry.date))}
                    </time>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <article key={selected.id} className="cc-news-entry">
          <header className="cc-news-entry-head">
            <h2>{selected.title}</h2>
            <time dateTime={selected.date}>{dateFormat.format(new Date(selected.date))}</time>
          </header>
          <div className="news-entry-body">
            <Markdown urlTransform={resolveNewsUrl} components={markdownComponents}>
              {selected.markdown}
            </Markdown>
          </div>
          {release && (
            <div className="cc-news-actions">
              <button type="button" onClick={() => window.overlayApi.openReleasePage(release.url)}>
                {m.update(release.version)}
              </button>
            </div>
          )}
        </article>
      </div>
    </ModalShell>
  )
}

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, MessageCircle, Send } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api, getErrorMessage } from "../api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { imageUrl } from "../utils/images.js";

const POLL_MS = 5000;

export default function MessagesPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [threads, setThreads] = useState(null);
  const [error, setError] = useState("");

  const loadThreads = useCallback(
    () =>
      api("/messages")
        .then(({ conversations }) => {
          setThreads(conversations);
          setError("");
        })
        .catch((requestError) => setError(getErrorMessage(requestError))),
    [],
  );

  useEffect(() => {
    loadThreads();
    const timer = setInterval(loadThreads, POLL_MS);
    return () => clearInterval(timer);
  }, [loadThreads]);

  return (
    <main className={`messages-page${id ? " has-thread" : ""}`}>
      <aside className="thread-list">
        <h1>Messages</h1>
        {error && <div className="notice error-notice">{error}</div>}
        {!threads && !error && <p className="muted">Loading messages…</p>}
        {threads?.length === 0 && (
          <p className="muted">No messages yet. Open a stay and contact its host to start one.</p>
        )}
        {threads?.map((thread) => {
          const isGuest = thread.guest?._id === user.id;
          const other = isGuest ? thread.host : thread.guest;
          const unread = thread._id === id ? 0 : isGuest ? thread.guestUnread : thread.hostUnread;
          return (
            <Link key={thread._id} to={`/messages/${thread._id}`} className={thread._id === id ? "active" : ""}>
              <img src={imageUrl(thread.listing?.image, 120)} alt="" />
              <span>
                <strong>{other?.name || "Former member"}</strong>
                <small>{thread.listing?.title}</small>
                <small className={unread ? "is-unread" : ""}>{thread.lastMessage}</small>
              </span>
              {unread > 0 && <b aria-label={`${unread} unread`}>{unread}</b>}
            </Link>
          );
        })}
      </aside>
      {id ? (
        <Thread key={id} id={id} userId={user.id} onSent={loadThreads} />
      ) : (
        <section className="thread thread-empty">
          <MessageCircle size={30} />
          <p>Choose a conversation</p>
        </section>
      )}
    </main>
  );
}

function Thread({ id, userId, onSent }) {
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef(null);

  const load = useCallback(
    () =>
      api(`/messages/${id}`)
        .then((data) => {
          setConversation(data.conversation);
          setMessages(data.messages);
          setError("");
        })
        .catch((requestError) => setError(getErrorMessage(requestError))),
    [id],
  );

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const newest = messages.at(-1)?._id;
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [newest]);

  async function send(event) {
    event.preventDefault();
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      await api(`/messages/${id}`, { method: "POST", body: { text } });
      setText("");
      await Promise.all([load(), onSent()]);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSending(false);
    }
  }

  const other = conversation && (conversation.guest?._id === userId ? conversation.host : conversation.guest);

  return (
    <section className="thread">
      <header>
        <Link to="/messages" className="thread-back" aria-label="All messages">
          <ArrowLeft size={18} />
        </Link>
        <div>
          <strong>{other?.name || "Conversation"}</strong>
          {conversation?.listing && <Link to={`/stays/${conversation.listing._id}`}>{conversation.listing.title}</Link>}
        </div>
      </header>
      <div className="thread-messages" ref={listRef} aria-live="polite">
        {conversation && !messages.length && <p className="muted">Say hello and ask anything about the stay.</p>}
        {messages.map((message) => (
          <div key={message._id} className={`bubble${message.sender === userId ? " mine" : ""}`}>
            <p>{message.text}</p>
            <time dateTime={message.createdAt}>
              {new Date(message.createdAt).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </time>
          </div>
        ))}
      </div>
      {error && <div className="notice error-notice">{error}</div>}
      <form onSubmit={send}>
        <input
          aria-label="Message"
          placeholder="Write a message"
          maxLength={2000}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <button className="primary-button" disabled={!conversation || sending || !text.trim()} aria-label="Send">
          <Send size={16} />
        </button>
      </form>
    </section>
  );
}

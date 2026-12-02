import { useEffect, useState } from "react";
import type { Category } from "../config";
import { defaultSettings, type Settings } from "../settings";

type Choice = Category | "ignore";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "team", label: "Team" },
  { value: "dev", label: "Dev" },
  { value: "nonDev", label: "Lead" },
  { value: "ignore", label: "Ignore" },
];
const ORDER: Record<Choice, number> = { team: 0, dev: 1, nonDev: 2, ignore: 3 };

interface Props {
  settings: Settings;
  // Logins seen on the dashboard (open PR authors and people I've reviewed), offered as quick adds.
  seen: string[];
  me?: string;
  onSave: (s: Settings) => void;
  onClose: () => void;
}

function toRows(s: Settings): Map<string, Choice> {
  const rows = new Map<string, Choice>(Object.entries(s.people));
  for (const login of s.ignoredUsers) rows.set(login, "ignore");
  return rows;
}

function fromRows(rows: Map<string, Choice>): Settings {
  const people: Record<string, Category> = {};
  const ignoredUsers: string[] = [];
  for (const [login, choice] of rows) {
    if (choice === "ignore") ignoredUsers.push(login);
    else people[login] = choice;
  }
  return { people, ignoredUsers };
}

export function SettingsPanel({ settings, seen, me, onSave, onClose }: Props) {
  const [rows, setRows] = useState(() => toRows(settings));
  const [newLogin, setNewLogin] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (login: string, choice: Choice | null) =>
    setRows((r) => {
      const next = new Map(r);
      if (choice) next.set(login, choice);
      else next.delete(login);
      return next;
    });

  const add = (login: string) => {
    const l = login.trim().replace(/^@/, "");
    if (l && l !== me && !rows.has(l)) set(l, "dev");
    setNewLogin("");
  };

  const sorted = [...rows].sort(
    ([a, ca], [b, cb]) =>
      ORDER[ca] - ORDER[cb] ||
      a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
  const suggestions = [...new Set(seen)]
    .filter((l) => l !== me && !rows.has(l))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal" role="dialog" aria-label="Settings">
        <div className="modal-head">
          <h2>People</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <p className="modal-hint">
          <strong>Team</strong> for people in your team, <strong>Dev</strong>{" "}
          for other devs, <strong>Lead</strong> for tech leads, and{" "}
          <strong>Ignore</strong> for anyone you don't want to see. Saved in
          this browser only.
        </p>

        <div className="people-list">
          {sorted.map(([login, choice]) => (
            <div className="person" key={login}>
              <span className="person-name">{login}</span>
              <div className="segmented">
                {CHOICES.map((c) => (
                  <button
                    key={c.value}
                    className={choice === c.value ? `on choice-${c.value}` : ""}
                    onClick={() => set(login, c.value)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <button
                className="icon-btn"
                onClick={() => set(login, null)}
                title="Remove from list"
                aria-label={`Remove ${login}`}
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <form
          className="add-person"
          onSubmit={(e) => {
            e.preventDefault();
            add(newLogin);
          }}
        >
          <input
            value={newLogin}
            onChange={(e) => setNewLogin(e.target.value)}
            placeholder="Add GitHub username"
          />
          <button type="submit" disabled={!newLogin.trim()}>
            Add
          </button>
        </form>

        {suggestions.length > 0 && (
          <div className="suggestions">
            <span className="muted">Seen on the dashboard:</span>
            {suggestions.map((l) => (
              <button key={l} className="suggest" onClick={() => add(l)}>
                + {l}
              </button>
            ))}
          </div>
        )}

        <div className="modal-foot">
          <button
            className="btn-ghost"
            onClick={() => setRows(toRows(defaultSettings()))}
          >
            Reset to defaults
          </button>
          <span className="spacer" />
          <button className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-primary"
            onClick={() => onSave(fromRows(rows))}
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

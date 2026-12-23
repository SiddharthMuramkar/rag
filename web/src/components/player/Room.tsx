// The page of a lesson or a practice. The title and the story come first, then the picture, then the rest of the words
// and a row of actions. That's the order on a phone, and the order for someone who listens to the page. A wide screen
// puts the picture on the left and keeps it in view while the words scroll by.

import type { ReactNode } from "react";
import type { RoomPage } from "./useRoomPage";

export interface RoomProps {
  /** Which page this is, for the styles. */
  name: string | number;
  page: RoomPage;
  header: ReactNode;
  /** A small line above the title. */
  eyebrow?: string;
  title: string;
  /** What to read before the picture. */
  story: ReactNode;
  pictureLabel: string;
  /** Changes when there's another picture. */
  pictureKey: string | number;
  picture: ReactNode;
  wordsLabel: string;
  /** Everything to read after the picture. */
  children: ReactNode;
  actions?: ReactNode;
}

export function Room({ name, page: { heading, picture: pictureBox, words, clip, spoken }, header, eyebrow, title, story, pictureLabel, pictureKey, picture, wordsLabel, children, actions }: RoomProps) {
  return (
    <div className="pl pl-room" data-step={name} data-clip={clip !== null}>
      {header}
      <main id="main-content" tabIndex={-1} className="pl-main outline-none">
        <div className="pl-lead pl-in" key={`lead ${name}`}>
          {eyebrow ? <p className="pl-eyebrow">{eyebrow}</p> : null}
          <h2 ref={heading} tabIndex={-1} className="pl-title">{title}</h2>
          {story}
        </div>
        <section ref={pictureBox} className="pl-picture" aria-label={pictureLabel} key={`picture ${pictureKey}`}>{picture}</section>
        <section ref={words} tabIndex={-1} className="pl-read pl-in outline-none" aria-label={wordsLabel} key={`words ${name}`}>{children}</section>
        {actions}
        <p className="sr-only" role="status">{spoken}</p>
      </main>
    </div>
  );
}

"use client";

import { Fragment } from "react";

import { accessCodeBoxes, formatAccessCode } from "@/lib/access-code";
import { cn } from "@/lib/utils";

/**
 * One real text field, drawn as a box per character. The field sits invisibly on top,
 * so pasting, autofill and screen readers work as usual.
 */
export function CodeInput({
  id,
  value,
  onChange,
  readOnly,
  invalid,
  describedBy,
  inputRef,
}: {
  id: string;
  value: string;
  onChange: (code: string) => void;
  readOnly?: boolean;
  invalid?: boolean;
  describedBy?: string;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const groups = accessCodeBoxes(value);
  const boxes = groups.flat();
  const firstEmpty = boxes.indexOf("");
  const groupStart = groups.map((_, n) => groups.slice(0, n).flat().length);

  // The boxes have no visible cursor to move, so typing always continues at the end.
  function keepCursorAtEnd(event: React.SyntheticEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const end = input.value.length;
    if (input.selectionStart === input.selectionEnd && input.selectionStart !== end) input.setSelectionRange(end, end);
  }

  return (
    <div className="group relative">
      <input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(event) => onChange(formatAccessCode(event.target.value))}
        onSelect={keepCursorAtEnd}
        readOnly={readOnly}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCapitalize="characters"
        autoCorrect="off"
        spellCheck={false}
        className="absolute inset-0 z-10 size-full cursor-text bg-transparent text-base text-transparent caret-transparent opacity-0 outline-none"
      />
      <div className="flex items-center gap-1 sm:gap-1.5" aria-hidden>
        {groups.map((group, groupIndex) => (
          <Fragment key={groupIndex}>
            {groupIndex > 0 && <span className="h-0.5 w-1.5 shrink-0 rounded-full bg-border sm:w-2" />}
            {group.map((character, n) => {
              const index = groupStart[groupIndex] + n;
              const isNext = index === firstEmpty;
              return (
                <span
                  key={n}
                  className={cn(
                    "flex h-11 min-w-0 flex-1 items-center justify-center rounded-lg border border-field bg-card font-mono text-base transition-[border-color,background-color,box-shadow] duration-200 ease-glide sm:h-13 sm:text-lg",
                    character && "bg-purple-tint",
                    isNext && !invalid && "group-focus-within:border-purple-soft group-focus-within:ring-3 group-focus-within:ring-purple-tint",
                    invalid && "border-invalid",
                  )}
                >
                  {character}
                  {isNext && <span className="caret hidden h-5 w-0.5 rounded-full bg-purple group-focus-within:block" />}
                </span>
              );
            })}
          </Fragment>
        ))}
      </div>
      {/* With every box full there is no next box, so the whole row shows the focus. */}
      {firstEmpty === -1 && (
        <span className="pointer-events-none absolute -inset-1.5 rounded-[14px] group-focus-within:ring-2 group-focus-within:ring-purple-soft" />
      )}
    </div>
  );
}

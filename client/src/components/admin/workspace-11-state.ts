import { useEffect } from "react";

export type Workspace11State = { dirty: boolean; blocked: boolean };
export type Workspace11StateChange = (state: Workspace11State) => void;

export function workspace11Changed(current: unknown, saved: unknown) {
  return JSON.stringify(current) !== JSON.stringify(saved);
}

export function useWorkspace11State(
  onChange: Workspace11StateChange | undefined,
  dirty: boolean,
  blocked: boolean
) {
  useEffect(() => {
    onChange?.({ dirty, blocked });
  }, [onChange, dirty, blocked]);
  useEffect(
    () => () => {
      onChange?.({ dirty: false, blocked: false });
    },
    [onChange]
  );
}

export function workspace11Combined(
  states: Record<string, Workspace11State>
): Workspace11State {
  return {
    dirty: Object.values(states).some(state => state.dirty),
    blocked: Object.values(states).some(state => state.blocked),
  };
}

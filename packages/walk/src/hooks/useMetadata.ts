// The metadata panel's rows (metadata.ts) for a walk, with each convertible row's unit choice. Every row starts in
// `defaultUnits` (the locale's system) and switches on its own.
import { useCallback, useMemo, useState } from 'react';
import type { UnitSystem } from '@ardsley-park-sound-walk/core';
import { metadataRows, type MetadataRow } from '../values/metadata';
import type { Walk } from './useWalk';

export function useMetadata(walk: Walk, defaultUnits: UnitSystem): MetadataRow[] {
  const [chosen, setChosen] = useState<Record<string, UnitSystem>>({});
  const toggle = useCallback(
    (rowId: string) =>
      setChosen((current) => ({
        ...current,
        [rowId]: (current[rowId] ?? defaultUnits) === 'metric' ? 'us' : 'metric',
      })),
    [defaultUnits],
  );
  const { values, live, isEdited, setOverride } = walk;
  return useMemo(
    () =>
      metadataRows(
        { values, live, isEdited, setOverride },
        { systemFor: (rowId) => chosen[rowId] ?? defaultUnits, toggle },
      ),
    [values, live, isEdited, setOverride, chosen, defaultUnits, toggle],
  );
}

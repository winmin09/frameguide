import { useCallback } from "react";

export function useFacesInPhoto() {
  return {
    clearFaces: useCallback(() => undefined, []),
    error: undefined,
    status: "ready" as const,
    faces: [],
  };
}

export async function loadDefaultModel() {
  return undefined;
}

export async function detectObjects() {
  return [];
}

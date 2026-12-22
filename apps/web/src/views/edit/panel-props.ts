import type { Dispatch } from 'react';
import type { EditAction, EditState } from './reducer.js';

export type Send = Dispatch<EditAction>;
export type ShowLayer = (layer: number, after: () => void) => void;

export interface PanelProps {
  state: EditState;
  send: Send;
}

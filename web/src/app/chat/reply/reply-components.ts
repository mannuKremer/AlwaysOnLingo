import { Comparison } from '../../api/types';

/**
 * Generative UI: the components a reply may show. The model asks for one with an AG-UI tool call;
 * the tool's name names the component and its arguments are the component's inputs. The service
 * checks them before it sends them.
 */
export interface ReplyComponent {
  name: 'show_comparison';
  props: Comparison;
}

/** The component a tool call asks for, or null for one this page does not know (a newer service). */
export function replyComponent(name: string, props: unknown): ReplyComponent | null {
  if (name === 'show_comparison' && props && typeof props === 'object' && 'words' in props) {
    return { name, props: props as Comparison };
  }
  return null;
}

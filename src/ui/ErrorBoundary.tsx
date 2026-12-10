import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  /** O que mostrar no lugar do que quebrou. Sem isto, não mostra nada. */
  fallback?: (reset: () => void) => ReactNode;
  /** Mudou a chave (outra tela, outra cena): tenta de novo do zero. */
  resetKey?: unknown;
  children: ReactNode;
}

interface State {
  failed: boolean;
  key: unknown;
}

/**
 * Segura o erro de um pedaço da interface. Sem isto, um erro em qualquer tela desmonta o app
 * inteiro, e o canvas junto: a tela fica preta e só recarregar resolve.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.key ? { failed: false, key: props.resetKey } : null;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[Constelados] erro segurado:", error, info.componentStack);
  }

  reset = () => this.setState({ failed: false });

  render() {
    if (this.state.failed) return this.props.fallback?.(this.reset) ?? null;
    return this.props.children;
  }
}

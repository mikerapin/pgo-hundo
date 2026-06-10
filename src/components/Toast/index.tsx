import './style.css';

type Props = {
  message: string;
  onDismiss: () => void;
};

export const Toast = ({ message, onDismiss }: Props) => (
  <div class="toast" role="alert" aria-live="polite">
    <span class="toast-message">{message}</span>
    <button type="button" class="toast-dismiss" onClick={onDismiss} aria-label="Dismiss">✕</button>
  </div>
);

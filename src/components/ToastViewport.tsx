import { useToast } from '../context/ToastContext';

export function ToastViewport() {
  const { toasts } = useToast();

  return (
    <div className="cf-toast-viewport" id="toastViewport">
      {toasts.map((toast) => (
        <div key={toast.id} className={`cf-toast${toast.visible ? ' show' : ''}`}>
          {toast.message}
        </div>
      ))}
    </div>
  );
}

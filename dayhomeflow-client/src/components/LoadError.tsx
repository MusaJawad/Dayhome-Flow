import BusyButton from "./BusyButton";

type Props = { message: string; isRetrying: boolean; onRetry: () => void };

function LoadError({ message, isRetrying, onRetry }: Props) {
  return (
    <div className="load-error">
      <p role="alert">{message}</p>
      <BusyButton className="button-quiet" isBusy={isRetrying} busyLabel="Trying" onClick={onRetry}>Try again</BusyButton>
    </div>
  );
}

export default LoadError;

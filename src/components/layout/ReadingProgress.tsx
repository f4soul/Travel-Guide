import { useScrollProgress } from '../../hooks/useScrollProgress';

export const ReadingProgress = () => {
  const { scrollProgress } = useScrollProgress();

  return (
    <div className="reading-progress">
      <div
        className="reading-progress-bar"
        style={{ transform: `scaleX(${scrollProgress / 100})` }}
      />
    </div>
  );
};

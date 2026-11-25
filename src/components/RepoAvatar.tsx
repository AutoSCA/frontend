import { useEffect, useState } from 'react';
import { getRepoAvatarUrl } from '../utils/format';

interface RepoAvatarProps {
  url: string;
}

export function RepoAvatar({ url }: RepoAvatarProps) {
  const src = getRepoAvatarUrl(url);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return <span className="cf-repo-avatar cf-repo-avatar--empty" aria-hidden="true" />;
  }

  return (
    <img
      className="cf-repo-avatar"
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

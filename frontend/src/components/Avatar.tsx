import type { User } from '../api';

/** The traveller's own picture, or the default one until they add theirs. */
export function Avatar({ user, size = 40 }: { user: User; size?: number }) {
  const style = { width: size, height: size };
  if (user.avatar_version)
    return (
      <img
        className="avatar"
        src={`/api/account/avatar?v=${user.avatar_version}`}
        alt=""
        width={size}
        height={size}
        style={style}
      />
    );
  return (
    <svg className="avatar avatar-default" viewBox="0 0 40 40" style={style} aria-hidden="true">
      <circle cx="20" cy="20" r="20" />
      <circle cx="20" cy="15.5" r="7" />
      <path d="M6.5 34.5c2.6-6.2 7.6-9.5 13.5-9.5s10.9 3.3 13.5 9.5A19.9 19.9 0 0 1 20 40 19.9 19.9 0 0 1 6.5 34.5Z" />
    </svg>
  );
}

import React from 'react';
import { isProfileAvatar } from './journal-observations.js';

export default function ProfileAvatar({ avatar, username = '' }) {
  return <span className="profile-avatar" aria-hidden="true">
    {username[0]?.toUpperCase()}
    {isProfileAvatar(avatar) && <img key={avatar} src={avatar} loading="lazy" alt="" onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

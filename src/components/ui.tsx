import React, { useEffect, useRef, useState, createContext, useContext, useCallback } from 'react';
import { absUrl } from '../lib/api';

// ============================= Icons =============================
const PATHS: Record<string, string> = {
  hash: 'M10.987 4.71a1 1 0 0 0-1.974.23L8.6 9.5H5.5a1 1 0 1 0 0 2h2.9l-.4 4H5a1 1 0 1 0 0 2h2.8l-.4 3.56a1 1 0 0 0 1.99.22L9.8 17.5h4l-.4 3.56a1 1 0 0 0 1.99.22l.42-3.78h3.19a1 1 0 1 0 0-2h-2.99l.4-4h3.09a1 1 0 1 0 0-2h-2.89l.4-3.56a1 1 0 0 0-1.99-.22l-.44 3.78h-4l.4-3.56ZM14.2 11.5l-.4 4h-4l.4-4h4Z',
  megaphone: 'M3 9v6a1 1 0 0 0 1 1h3l2 5h2l-2-5.1c3.2-.6 6.9-2 10-4.9V4c-3.4 2.6-7.2 4.2-10.6 4.6A1 1 0 0 0 8 9H4a1 1 0 0 0-1 0Zm2 1h2v4H5v-4Zm14-3.5c-2 1.5-4.2 2.6-6.5 3.2V9c2.3-.6 4.5-1.7 6.5-3.2v1.7Z',
  forum: 'M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3v3.2a.8.8 0 0 1-1.3.62L11 16H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm2 4h12v1.6H6V8Zm0 4h9v1.6H6V12Z',
  volume: 'M12 3a1 1 0 0 0-1 1v16a1 1 0 0 0 1.6.8l5.3-4H20a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-2.7l-5.3-4a1 1 0 0 0-.6-.2H12Zm-8 8a4 4 0 0 1 2-3.46v6.92A4 4 0 0 1 4 11Z',
  volumeX: 'M12 3a1 1 0 0 0-1 1v16a1 1 0 0 0 1.6.8l5.3-4H20a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-2.7l-5.3-4a1 1 0 0 0-.6-.2H12ZM6.7 8.3a1 1 0 0 0-1.4 0L4 9.6 2.7 8.3a1 1 0 1 0-1.4 1.4L2.6 11l-1.3 1.3a1 1 0 1 0 1.4 1.4L4 12.4l1.3 1.3a1 1 0 0 0 1.4-1.4L5.4 11l1.3-1.3a1 1 0 0 0 0-1.4Z',
  lock: 'M12 2a5 5 0 0 0-5 5v2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 7V7a3 3 0 1 1 6 0v2H9Z',
  compass: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.6 5.9-2.3 5.8a1 1 0 0 1-.56.56L7.9 16.6a1 1 0 0 1-1.3-1.3l2.3-5.8a1 1 0 0 1 .56-.56l5.84-2.3a1 1 0 0 1 1.3 1.3ZM12 13.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z',
  settings: 'M10.56 1.1c-.46.05-.7.53-.64.98.09.64.06 1.35-.17 2.03-.55.19-1.07.44-1.55.75a5.6 5.6 0 0 0-2.02-.43c-.3-.37-.69-.7-1.14-.95-.4-.22-.95-.05-1.13.38-.18.44.04.94.47 1.14.4.19.75.44 1.03.74a5.6 5.6 0 0 0-.76 2.02c-.64.1-1.27.33-1.85.7-.44.27-.53.85-.23 1.26.3.4.87.47 1.28.18.45-.31.96-.52 1.48-.6.19.56.46 1.1.8 1.6a5.6 5.6 0 0 0-.42 2c-.37.3-.7.7-.95 1.14-.22.4-.05.95.38 1.13.44.18.94-.04 1.14-.47.18-.4.44-.75.73-1.03a5.6 5.6 0 0 0 2.03.76c.09.64.33 1.27.7 1.85.27.44.85.53 1.26.23.4-.3.47-.87.18-1.28a3.6 3.6 0 0 1-.6-1.48 5.6 5.6 0 0 0 1.6-.8 5.6 5.6 0 0 0 2.01.42c.3.37.7.7 1.14.95.4.22.95.05 1.13-.38.18-.44-.04-.94-.47-1.14a3.6 3.6 0 0 1-.74-1.03 5.6 5.6 0 0 0 .76-2.03c.64-.09 1.27-.33 1.85-.7.44-.27.53-.85.23-1.26-.3-.4-.87-.47-1.28-.18a3.6 3.6 0 0 1-1.48.6 5.6 5.6 0 0 0-.6-1.48c.31-.45.52-.96.6-1.48.5-.08.99-.29 1.43-.6.4-.3.48-.87.18-1.28-.3-.4-.82-.5-1.26-.23a3.6 3.6 0 0 0-1.6.8 5.6 5.6 0 0 0-2.02-.42 3.6 3.6 0 0 0-.7-1.85c-.28-.41-.84-.53-1.27-.23Zm1.44 6.4a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  mic: 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Zm-7 9a1 1 0 0 0-1 1 7 7 0 0 0 6 6.93V21a1 1 0 1 0 2 0v-2.07A7 7 0 0 0 18 12a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 0 0-1-1Z',
  micOff: 'M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 4.4 2.65l1.3 1.3A4.98 4.98 0 0 0 16 12a1 1 0 1 1 2 0c0 1.6-.63 3-1.65 4.1l2.6 2.6a1 1 0 0 1-1.42 1.42l-2.05-2.06A6.96 6.96 0 0 1 13 18.93V21a1 1 0 1 1-2 0v-2.07A7 7 0 0 1 4.36 9.6l-2.3-2.3a1 1 0 0 1 1.42-1.42l16 16a1 1 0 0 1-1.42 1.42L4.6 9.85A5 5 0 0 0 8 12a1 1 0 0 1-2 0c0-.4.05-.8.13-1.17l-1.6-1.6A7 7 0 0 0 5 12c0 2.97 2.16 5.44 5 5.92V21a1 1 0 0 0 2 0v-3.08a6.98 6.98 0 0 0 3.06-1.06L9 11.8V5a3 3 0 0 1 3-3Z',
  headphones: 'M12 3a9 9 0 0 0-9 9v5a3 3 0 0 0 3 3h1a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H5v1a7 7 0 0 1 14 0v-1h-2a2 2 0 0 0-2 2v5a2 2 0 0 0 2 2h1a3 3 0 0 0 3-3v-5a9 9 0 0 0-9-9Z',
  headphonesOff: 'M12 3a9 9 0 0 0-9 9v5a3 3 0 0 0 3 3h1a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H5v1c0-1.3.36-2.53 1-3.58L3.7 7.12A9 9 0 0 0 3 12v5a3 3 0 0 0 3 3h1a2 2 0 0 0 2-2v-5a2 2 0 0 0-2-2H5.5l1.9 1.9c.37.06.6.1.6.1v5h-2v-5H5v5h2v-5h-2Zm8.3 3.9A9 9 0 0 1 21 12v5a3 3 0 0 1-3 3h-1a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h2v1a7 7 0 0 0-.58-2.83l1.88-1.27ZM3.3 2.3a1 1 0 0 1 1.4 0l16 16a1 1 0 0 1-1.4 1.4l-16-16a1 1 0 0 1 0-1.4Z',
  video: 'M3 6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-1.2l4.5 2.9a1 1 0 0 0 1.5-.84V7.14a1 1 0 0 0-1.5-.84L15 9.2V8a2 2 0 0 0-2-2H3Z',
  videoOff: 'M3.3 4.3a1 1 0 0 1 1.4 0l1.7 1.7H13a2 2 0 0 1 2 2v1.2l4.5-2.9a1 1 0 0 1 1.5.84v6.72a1 1 0 0 1-1.5.84l-1.7-1.1 2.1 2.1a1 1 0 0 1-1.4 1.4l-16-16a1 1 0 0 1 0-1.4ZM5 8.2v7.6A2 2 0 0 0 7 18h6a2 2 0 0 0 1.7-1L5 8.2Z',
  screen: 'M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-6v2h3a1 1 0 1 1 0 2H7a1 1 0 1 1 0-2h3v-2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 2v9h16V6H4Z',
  phone: 'M6.6 2.7c.5-.5 1.3-.5 1.8 0l2.6 2.6c.5.5.5 1.3 0 1.8l-1.6 1.6a.8.8 0 0 0-.1 1 15.6 15.6 0 0 0 5 5c.3.2.7.2 1-.1l1.6-1.6c.5-.5 1.3-.5 1.8 0l2.6 2.6c.5.5.5 1.3 0 1.8l-1.3 1.3c-1.3 1.3-3.3 1.7-5 .9a21 21 0 0 1-10.9-10.9c-.8-1.7-.4-3.7.9-5l1.3-1.3Z',
  phoneOff: 'M3.7 3.3a1 1 0 0 0-1.4 1.4l1.9 1.9A17.9 17.9 0 0 0 2 12c0 3.3 1.4 5.5 3.5 5.5H8l1.5-4-2.3-1.2a1 1 0 0 1-.3-1.5 10.4 10.4 0 0 1 1.9-2l11.2 11.2a1 1 0 0 0 1.4-1.4l-18-18Zm9.8 5.2c1.2 1 2.2 2.3 2.7 3.8l-1.9 1 1.6 4.2h2.6c1.3 0 2.4-1 2.4-2.5 0-4.9-3.6-9.5-8.6-11.4a1 1 0 0 0-1.3.9l2.5 4Z',
  search: 'M10 4a6 6 0 1 0 3.72 10.71l4.29 4.3a1 1 0 0 0 1.41-1.42l-4.29-4.29A6 6 0 0 0 10 4Zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z',
  pin: 'M14.2 2.2a1.3 1.3 0 0 0-2.2.6l-.4 2.1-4.6 4.6-2.1-.4a1.3 1.3 0 0 0-1.1 2.2l3 3-2.6 3.9a1 1 0 0 0 1.3 1.3l3.9-2.6 3 3a1.3 1.3 0 0 0 2.2-1.1l-.4-2.1 4.6-4.6 2.1-.4a1.3 1.3 0 0 0 .6-2.2l-7.2-7.3Z',
  gift: 'M4 8h16v2H4V8Zm1 3h14v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-9Zm5.5-9a2.5 2.5 0 0 1 1.5 4.5V7h-4a2.5 2.5 0 0 1 2.5-5Zm3 0a2.5 2.5 0 0 0-1.5 4.5V7h4A2.5 2.5 0 0 0 13.5 2ZM11 13h2v2h2v2h-2v2h-2v-2H9v-2h2v-2Z',
  sticker: 'M5 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8l8-8V5a2 2 0 0 0-2-2H5Zm8 16v-4a2 2 0 0 1 2-2h4l-6 6ZM7 7h10v2H7V7Zm0 4h6v2H7v-2Z',
  emoji: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM8.5 10a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm7 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM12 18c-2.3 0-4.3-1.4-5.2-3.4a.9.9 0 0 1 .85-1.25h8.7a.9.9 0 0 1 .85 1.25A5.7 5.7 0 0 1 12 18Z',
  plus: 'M12 4a1 1 0 0 0-1 1v6H5a1 1 0 1 0 0 2h6v6a1 1 0 1 0 2 0v-6h6a1 1 0 1 0 0-2h-6V5a1 1 0 0 0-1-1Z',
  folderChevron: 'M8.3 5.3a1 1 0 0 0-1.4 1.4l4.3 4.3-4.3 4.3a1 1 0 1 0 1.4 1.4l5-5a1 1 0 0 0 0-1.4l-5-5Z',
  members: 'M8 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm8 1a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM8 13c-3 0-6 1.6-6 4.3V20h12v-2.7C14 14.6 11 13 8 13Zm8 1.5c-.8 0-1.6.1-2.3.3 1.4 1 2.3 2.4 2.3 4.2v1h5v-2.2c0-2.1-2.6-3.3-5-3.3Z',
  bell: 'M12 2a6 6 0 0 0-6 6v3.6l-1.7 3.1a1 1 0 0 0 .88 1.48h13.64a1 1 0 0 0 .88-1.48L18 11.6V8a6 6 0 0 0-6-6Zm0 18a3 3 0 0 0 3-2.8H9A3 3 0 0 0 12 20Z',
  inbox: 'M4 4h16a1 1 0 0 1 1 1v11h-5.2a3 3 0 0 1-5.6 0H3V5a1 1 0 0 1 1-1Zm5 3a1 1 0 0 0-1 1v2h3v-1.6a1.4 1.4 0 1 1 2.8 0V10h3V8a1 1 0 0 0-1-1H9Zm-6 11h7.2a5 5 0 0 0 3.8 3.9A1 1 0 0 0 15 21h4a3 3 0 0 0 3-3v-2h-2v2h-3.1a5 5 0 0 1-8 0H3v-2H1v2a3 3 0 0 0 3 3Z',
  help: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 15.5a1.25 1.25 0 1 1 0 2.5 1.25 1.25 0 0 1 0-2.5Zm.9-3.4c-.4.3-.9.6-.9 1.4H10c0-1.5.9-2.1 1.6-2.6.6-.4 1-.8 1-1.4a1.6 1.6 0 0 0-3.2 0H7.5a3.5 3.5 0 0 1 7 0c0 1.4-1 2.1-1.6 2.6Z',
  invite: 'M19 14h-2v3h-3v2h3v3h2v-3h3v-2h-3v-3ZM9 6a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM9 15c-3 0-6 1.6-6 4.3V21h12v-1.7C15 16.6 12 15 9 15Z',
  people: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8v-1.5C5 15.5 8.1 14 12 14s7 1.5 7 4.5V20H5Z',
  reply: 'M10 6 4 11l6 5v-3.5c4.5 0 7.5 1.5 9.5 5 .3-4.5-2.5-8.8-9.5-9.4V6Z',
  edit: 'M19.3 3.7a2.4 2.4 0 0 0-3.4 0l-1.1 1.1 3.4 3.4 1.1-1.1a2.4 2.4 0 0 0 0-3.4ZM13.4 6.2 4 15.6V19h3.4l9.4-9.4-3.4-3.4Z',
  trash: 'M15 3.5V5h4.5a1 1 0 1 1 0 2H20v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7h-.5a1 1 0 0 1 0-2H8V3.5c0-.8.7-1.5 1.5-1.5h4c.8 0 1.5.7 1.5 1.5ZM8.5 9a1 1 0 0 0-1 1v8a1 1 0 1 0 2 0v-8a1 1 0 0 0-1-1Zm3 0a1 1 0 0 0-1 1v8a1 1 0 1 0 2 0v-8a1 1 0 0 0-1-1Zm3 0a1 1 0 0 0-1 1v8a1 1 0 1 0 2 0v-8a1 1 0 0 0-1-1Z',
  thread: 'M4 5h16v2H4V5Zm0 5h12v2H4v-2Zm0 5h8v2H4v-2Zm13 1.5 3.5-3.5H21v5h-1.5L16 16.5Z',
  replyThread: 'M9 5 3.5 9.5 9 14v-3.1c3.6 0 6 1.2 7.6 4 .24-3.6-2-7-7.6-7.5V5Zm8 9.5h4v5h-4v-5Z',
  download: 'M12 3a1 1 0 0 0-1 1v9.6l-3.3-3.3a1 1 0 1 0-1.4 1.4l5 5a1 1 0 0 0 1.4 0l5-5a1 1 0 1 0-1.4-1.4L13 13.6V4a1 1 0 0 0-1-1ZM5 19a1 1 0 1 0 0 2h14a1 1 0 1 0 0-2H5Z',
  x: 'M18.4 4.6a1 1 0 0 0-1.4 0L12 9.6 7 4.6a1 1 0 1 0-1.4 1.4l5 5-5 5a1 1 0 1 0 1.4 1.4l5-5 5 5a1 1 0 0 0 1.4-1.4l-5-5 5-5a1 1 0 0 0 0-1.4Z',
  chevronDown: 'M6.3 9.3a1 1 0 0 1 1.4 0l4.3 4.3 4.3-4.3a1 1 0 1 1 1.4 1.4l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 0 1 0-1.4Z',
  chevronRight: 'M9.3 6.3a1 1 0 0 1 1.4 0l5 5a1 1 0 0 1 0 1.4l-5 5a1 1 0 1 1-1.4-1.4L13.6 12 9.3 7.7a1 1 0 0 1 0-1.4Z',
  chevronLeft: 'M14.7 6.3a1 1 0 0 1 0 1.4L10.4 12l4.3 4.3a1 1 0 1 1-1.4 1.4l-5-5a1 1 0 0 1 0-1.4l5-5a1 1 0 0 1 1.4 0Z',
  arrowDown: 'M12 4a1 1 0 0 0-1 1v11.6l-3.8-3.8a1 1 0 1 0-1.4 1.4l5.5 5.5c.4.4 1 .4 1.4 0l5.5-5.5a1 1 0 1 0-1.4-1.4L13 16.6V5a1 1 0 0 0-1-1Z',
  menu: 'M3 6h18v2H3V6Zm0 5h18v2H3v-2Zm0 5h18v2H3v-2Z',
  dots: 'M5 11a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z',
  send: 'M3.3 20.6a1 1 0 0 1-1-1.2l1.3-5.3a1 1 0 0 1 .8-.75l6.3-1.1a.25.25 0 0 0 0-.5L4.4 10.6a1 1 0 0 1-.8-.76L2.3 4.6a1 1 0 0 1 1.3-1.14l17.2 6.1a1.2 1.2 0 0 1 0 2.26L3.6 18a1 1 0 0 1-.3.05Z',
  check: 'M9.3 17.2 4.5 12.4l-1.4 1.4 6.2 6.2 12.6-12.6-1.4-1.4L9.3 17.2Z',
  checkCircle: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1.2 14.5-4.5-4.5 1.4-1.4 3.1 3.1 7.5-7.5 1.4 1.4-8.9 8.9Z',
  info: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 14h-2v-6h2v6Zm0-8h-2V6h2v2Z',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm.4 2L12 11.4 19.6 6H4.4ZM20 8.1l-8 6-8-6V18h16V8.1Z',
  mailCheck: 'M20.3 12.7a6 6 0 0 1-3.2 3.2 6 6 0 0 1-7-1.1 6 6 0 0 1 0-8.5 6 6 0 0 1 8.5 0 6 6 0 0 1 1.7 4.2v.2Zm-2-2.9-1.4-1.4-3.4 3.4-1.4-1.4-1.4 1.4 2.8 2.8 4.8-4.8ZM2 6.2V18a2 2 0 0 0 2 2h9.1a8 8 0 0 1-1.6-2H4v-9.9l6.5 4.9a2.4 2.4 0 0 0 3 0l2-1.5a8 8 0 0 1-.9-2.6l-2.6 2-8-5.7H2Z',
  wifiOff: 'M2.3 3.7a1 1 0 0 1 1.4-1.4l17 17a1 1 0 0 1-1.4 1.4l-17-17ZM12 18.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM7.3 14.4a6.7 6.7 0 0 0-1.8 1.3l1.4 1.4a4.7 4.7 0 0 1 4.9-1l-2.3-2.3c-.8.1-1.6.3-2.2.6Zm-.9-4.6c-1.5.8-2.8 1.8-3.9 3l1.4 1.4a11.6 11.6 0 0 1 3.4-2.4l-.9-2Zm4.4-2.9c-2.6.2-5 1.1-6.9 2.6l.9 2A10.6 10.6 0 0 1 12 9c.6 0 1.2 0 1.7.1l-2.9-2.2Zm5.1 1.4a12 12 0 0 0-3.4-1.7L21 13a12 12 0 0 0-5.1-4.7Zm-1.6 6.5a4.6 4.6 0 0 1 1.9 1.1l1.4-1.4a6.6 6.6 0 0 0-3.3-1.7v2ZM17 7.4A14.4 14.4 0 0 0 12 6c-1.8 0-3.5.3-5 .9l1.6 1.2c1-.2 2.2-.4 3.4-.4 1.8 0 3.4.3 5 .9v-1.2Z',
  paperclip: 'M16 5.5a3.5 3.5 0 0 0-5 0L4.6 12a5.5 5.5 0 0 0 7.8 7.8l6-6a1 1 0 0 0-1.4-1.4l-6 6a3.5 3.5 0 0 1-5-5L12.6 7a1.5 1.5 0 0 1 2 2l-6.3 6.4a.5.5 0 0 1-.7-.7l6.3-6.4a3.5 3.5 0 0 0 0-4.9Z',
  file: 'M6 2h7l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm7 1.5V8h4.5L13 3.5ZM8 12h8v1.6H8V12Zm0 3.4h8V17H8v-1.6Z',
  crown: 'M4 8l4 4 4-7 4 7 4-4-1.5 10h-13L4 8Z',
  shield: 'M12 2 4 5v6c0 5 3.4 9.4 8 11 4.6-1.6 8-6 8-11V5l-8-3Z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 5h-2v6.4l4.3 2.6 1-1.7-3.3-2V7Z',
  logout: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v-2H5V6h5V4Zm4.6 3.3a1 1 0 0 0-1.4 1.4L15.3 11H8a1 1 0 1 0 0 2h7.3l-2.3 2.3a1 1 0 1 0 1.4 1.4l4-4a1 1 0 0 0 0-1.4l-4-4Z',
  copy: 'M8 2h9a2 2 0 0 1 2 2v11h-2V4H8V2ZM5 6h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm0 2v12h9V8H5Z',
  flag: 'M5 3a1 1 0 0 1 1 1v1h11.5a1 1 0 0 1 .8 1.6L15.9 10l2.4 3.4a1 1 0 0 1-.8 1.6H6v6a1 1 0 1 1-2 0V4a1 1 0 0 1 1-1Zm1 4v6h9.5L13.6 10 15.5 7H6Z',
  ban: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM4 12a8 8 0 0 1 12.9-6.3L5.7 16.9A8 8 0 0 1 4 12Zm8 8a8 8 0 0 1-4.9-1.7L18.3 7.1A8 8 0 0 1 12 20Z',
  warn: 'M12.9 3.4 22.3 19a1 1 0 0 1-.9 1.5H2.6a1 1 0 0 1-.9-1.5L11.1 3.4a1 1 0 0 1 1.8 0ZM12 9a1 1 0 0 0-1 1v4a1 1 0 1 0 2 0v-4a1 1 0 0 0-1-1Zm0 7.5a1.25 1.25 0 1 0 0 2.5 1.25 1.25 0 0 0 0-2.5Z',
  at: 'M12 2a10 10 0 1 0 4.6 18.9l-.9-1.8A8 8 0 1 1 20 12v1a1.5 1.5 0 0 1-3 0V7h-2v1a4.5 4.5 0 1 0 .5 6.3A3.5 3.5 0 0 0 22 13v-1A10 10 0 0 0 12 2Zm0 6.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7Z',
  plusCircle: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm1 9h4v2h-4v4h-2v-4H7v-2h4V7h2v4Z',
  folderPlus: 'M4 4h5.6l1.7 2H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm7 6v2H9v2h2v2h2v-2h2v-2h-2v-2h-2Z',
  micHeadphoneSettings: 'M12 2a4 4 0 0 0-4 4v2H6.5A1.5 1.5 0 0 0 5 9.5v5A1.5 1.5 0 0 0 6.5 16H8v-8a4 4 0 1 1 8 0v8h1.5a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 17.5 8H16V6a4 4 0 0 0-4-4Z',
  camera: 'M4 7h3l1.5-2h7L17 7h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  boost: 'M4.8 4.5 12 2l7.2 2.5v6.9c0 4.3-3 8.3-7.2 9.6-4.2-1.3-7.2-5.3-7.2-9.6V4.5Zm6.2 3v3.6a2.5 2.5 0 1 0 2 0V7.5h-2Z',
  apps: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  keys: 'M14 3a5 5 0 0 0-4.6 3H3v4h2v3h3v-3h1.4A5 5 0 1 0 14 3Zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm-4.5 8H21v2H9.5v-2Zm3 4H21v2h-8.5v-2Z',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm7.9 9h-3.4a15 15 0 0 0-1.2-5.7A8 8 0 0 1 19.9 11ZM12 4.1c.9 1.2 2 3.5 2.3 6.9H9.7C10 7.6 11.1 5.3 12 4.1ZM8.7 5.3A15 15 0 0 0 7.5 11H4.1a8 8 0 0 1 4.6-5.7ZM4.1 13h3.4c.2 2.2.6 4.2 1.2 5.7A8 8 0 0 1 4.1 13ZM12 19.9c-.9-1.2-2-3.5-2.3-6.9h4.6c-.3 3.4-1.4 5.7-2.3 6.9Zm3.3-1.2a15 15 0 0 0 1.2-5.7h3.4a8 8 0 0 1-4.6 5.7Z',
  bellOff: 'M12 2a6 6 0 0 0-6 6v3.6l-1.7 3.1a1 1 0 0 0 .88 1.48h13.64a1 1 0 0 0 .88-1.48L18 11.6V8a6 6 0 0 0-6-6Zm0 18a3 3 0 0 0 3-2.8H9A3 3 0 0 0 12 20ZM3.3 2.3a1 1 0 0 1 1.4 0l16 16a1 1 0 0 1-1.4 1.4l-16-16a1 1 0 0 1 0-1.4Z',
  refresh: 'M12 4a8 8 0 0 1 7.4 5h-3.4a1 1 0 1 0 0 2h5a1 1 0 0 0 1-1V5a1 1 0 1 0-2 0v2.3A10 10 0 0 0 2 12h2a8 8 0 0 1 8-8Zm-9 9a1 1 0 0 0-1 1v5a1 1 0 1 0 2 0v-2.3A10 10 0 0 0 22 12h-2a8 8 0 0 1-7.4 5 8 8 0 0 1-7.4-5h3.4a1 1 0 1 0 0-2h-5Z',
  eye: 'M12 5c5 0 9 4.4 10 7-1 2.6-5 7-10 7S3 14.6 2 12c1-2.6 5-7 10-7Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0 2a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  link: 'M10.6 13.4a1 1 0 0 1 0-1.4l4-4a3 3 0 0 1 4.2 4.2l-2 2a1 1 0 1 1-1.4-1.4l2-2a1 1 0 0 0-1.4-1.4l-4 4a1 1 0 0 1-1.4 0Zm2.8-2.8a1 1 0 0 1 0 1.4l-4 4a3 3 0 0 1-4.2-4.2l2-2a1 1 0 1 1 1.4 1.4l-2 2a1 1 0 1 0 1.4 1.4l4-4a1 1 0 0 1 1.4 0Z',
  dblCheck: 'M2 12.4 5.6 16l1.4-1.4L3.4 11 2 12.4Zm5 3.6L8.4 17.4 17.4 8.4 16 7l-9 9Zm5-1.2L13.4 16.2 22 7.6 20.6 6.2 12 14.8Z',
};

export function Icon({ name, size = 20, className = '' }: { name: keyof typeof PATHS | string; size?: number; className?: string }) {
  const path = PATHS[name] || PATHS.help;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} className={className} fill="currentColor" aria-hidden="true">
      <path d={path} fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}

// ============================= Responsive helpers =============================
const mq = window.matchMedia?.('(max-width: 767px)');
const touchMq = window.matchMedia?.('(hover: none), (pointer: coarse)');

/** True when the viewport is phone-width. Reactive. */
export function useIsMobile(): boolean {
  const [m, setM] = useState(!!mq?.matches);
  useEffect(() => {
    const fn = (e: MediaQueryListEvent) => setM(e.matches);
    mq?.addEventListener('change', fn);
    return () => mq?.removeEventListener('change', fn);
  }, []);
  return m;
}

/** True on touch-first devices (phones/tablets). Static — hover interactions are disabled there. */
export const isTouchDevice = !!touchMq?.matches;

// ============================= Brand =============================
export function ReforgeLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-label="Discord Reforge">
      <rect width="64" height="64" rx="16" fill="#5865F2" />
      <path d="M20 44 L20 20 Q20 16 24 16 L38 16 Q46 16 46 25 Q46 33 38 34 L46 44 L39 44 L31.5 34.5 L26 34.5 L26 44 Z M26 22 L26 28.5 L37 28.5 Q40 28.5 40 25.25 Q40 22 37 22 Z" fill="#ffffff" />
      <circle cx="47" cy="18" r="3" fill="#f0b232" />
    </svg>
  );
}

// ============================= Presence dot =============================
export const PRESENCE_COLORS: Record<string, string> = {
  online: 'var(--green)',
  idle: 'var(--yellow)',
  dnd: 'var(--red)',
  offline: '#80848e',
};

export function PresenceDot({ status, size = 10, className = '' }: { status?: string; size?: number; className?: string }) {
  const color = PRESENCE_COLORS[status || 'offline'] || PRESENCE_COLORS.offline;
  if (status === 'idle') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" className={className}>
        <circle cx="6" cy="6" r="5" fill={color} />
        <circle cx="3.8" cy="4" r="2.6" fill="var(--bg-panel)" />
      </svg>
    );
  }
  if (status === 'dnd') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" className={className}>
        <circle cx="6" cy="6" r="5" fill={color} />
        <rect x="2.5" y="5" width="7" height="2" rx="1" fill="var(--bg-panel)" />
      </svg>
    );
  }
  if (status === 'offline') {
    return (
      <svg width={size} height={size} viewBox="0 0 12 12" className={className}>
        <circle cx="6" cy="6" r="5" fill={color} />
        <circle cx="6" cy="6" r="2.2" fill="var(--bg-panel)" />
      </svg>
    );
  }
  return <svg width={size} height={size} viewBox="0 0 12 12" className={className}><circle cx="6" cy="6" r="5" fill={color} /></svg>;
}

// ============================= Avatar =============================
const AVATAR_COLORS = ['#5865f2', '#757e8a', '#00b0f4', '#f0b232', '#23a55a', '#eb459e', '#ff7847', '#906afe'];

export function Avatar({ user, size = 40, status, showStatus = false, className = '' }: {
  user: { username?: string; display_name?: string; avatar?: string | null; id?: string } | null | undefined;
  size?: number;
  status?: string;
  showStatus?: boolean;
  className?: string;
}) {
  const name = user?.display_name || user?.username || '?';
  const seed = (user?.id || name).split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const color = AVATAR_COLORS[seed % AVATAR_COLORS.length];
  const inner = user?.avatar
    ? <img src={absUrl(`/uploads/${user.avatar}`)} alt={name} width={size} height={size} className="h-full w-full object-cover" loading="lazy" />
    : <span style={{ fontSize: size * 0.42 }} className="font-medium text-white leading-none">{name.slice(0, 1).toUpperCase()}</span>;
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      <div className="h-full w-full overflow-hidden rounded-full flex items-center justify-center no-select" style={{ background: user?.avatar ? 'transparent' : color }}>
        {inner}
      </div>
      {showStatus && (
        <div className="absolute -bottom-0.5 -right-0.5 rounded-full p-[2px]" style={{ background: 'var(--bg-panel)' }}>
          <PresenceDot status={status} size={Math.max(9, size * 0.28)} />
        </div>
      )}
    </div>
  );
}

export function ServerIcon({ server, size = 48 }: { server: { name: string; icon: string | null; id: string }; size?: number }) {
  if (server.icon) {
    return <img src={absUrl(`/uploads/${server.icon}`)} width={size} height={size} className="h-full w-full object-cover" alt={server.name} loading="lazy" />;
  }
  const initials = server.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  const seed = server.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const color = AVATAR_COLORS[seed % AVATAR_COLORS.length];
  return (
    <div className="flex h-full w-full items-center justify-center no-select font-semibold text-white" style={{ fontSize: size * 0.38, background: color }}>
      {initials}
    </div>
  );
}

// ============================= Buttons =============================
export function Button({ children, variant = 'primary', size = 'md', className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'link' | 'success' | 'outline';
  size?: 'sm' | 'md' | 'lg';
}) {
  const base = 'font-medium rounded-[8px] transition-all ring-focus disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.99]';
  const sizes = { sm: 'px-3 py-1.5 text-sm min-h-[32px]', md: 'px-4 py-2 text-[15px] min-h-[40px]', lg: 'px-5 py-2.5 text-base min-h-[46px]' };
  const variants: Record<string, string> = {
    primary: 'bg-brand hover:bg-brand-hover text-white shadow-sm',
    secondary: 'bg-[#4e5058] hover:bg-[#6d6f78] text-white',
    danger: 'bg-red hover:bg-[#a12d31] text-white',
    success: 'bg-green hover:bg-[#1a7f47] text-white',
    ghost: 'hover:bg-hover text-txt',
    link: 'text-link hover:underline px-0',
    outline: 'border border-[#4e5058] hover:border-[#949ba4] text-txt',
  };
  return <button className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props}>{children}</button>;
}

/** Compact square icon button with consistent hover + touch sizing. */
export function IconButton({ icon, label, size = 20, danger, active, className = '', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: string; label: string; size?: number; danger?: boolean; active?: boolean;
}) {
  return (
    <Tooltip label={label} side="top">
      <button
        aria-label={label}
        className={`rounded-[6px] p-2 transition-colors ${danger ? 'text-txt-muted hover:text-red hover:bg-red/10' : active ? 'text-txt bg-hover' : 'text-txt-muted hover:text-txt hover:bg-hover'} ${className}`}
        {...props}
      >
        <Icon name={icon} size={size} />
      </button>
    </Tooltip>
  );
}

// ============================= Inputs =============================
export function TextField({ label, error, className = '', ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">{label}{props.required && <span className="text-red"> *</span>}</span>}
      <input
        className="w-full rounded-[8px] bg-tertiary px-3 py-2.5 min-h-[44px] text-[15px] text-txt outline-none border-2 border-transparent focus:border-brand placeholder:text-txt-faint transition-colors"
        {...props}
      />
      {error && <span className="mt-1.5 block text-[13px] text-red">{error}</span>}
    </label>
  );
}

export function TextArea({ label, className = '', ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: string }) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">{label}</span>}
      <textarea
        className="w-full resize-none rounded-[8px] bg-tertiary px-3 py-2.5 text-[15px] text-txt outline-none border-2 border-transparent focus:border-brand placeholder:text-txt-faint transition-colors"
        {...props}
      />
    </label>
  );
}

export function Switch({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label?: string; description?: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded px-2 py-2.5 text-left hover:bg-hover/60"
    >
      <span className="min-w-0">
        {label && <span className="block text-[15px] text-txt">{label}</span>}
        {description && <span className="block text-[13px] text-txt-muted">{description}</span>}
      </span>
      <span
        className="relative inline-block h-6 w-11 shrink-0 rounded-full transition-colors"
        style={{ background: checked ? 'var(--green)' : '#80848e' }}
      >
        <span
          className="absolute top-1 h-4 w-4 rounded-full bg-white transition-all"
          style={{ left: checked ? 24 : 4 }}
        />
      </span>
    </button>
  );
}

export function Select({ label, value, onChange, options, className = '' }: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      {label && <span className="mb-2 block text-[13px] font-semibold uppercase tracking-wide text-txt-muted">{label}</span>}
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-[8px] bg-tertiary px-3 py-2.5 min-h-[44px] text-[15px] text-txt outline-none border-2 border-transparent focus:border-brand"
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

// ============================= Toasts =============================
type ToastKind = 'info' | 'success' | 'error';
interface ToastItem { id: number; msg: string; kind: ToastKind; }
let pushToast: ((t: ToastItem) => void) | null = null;
let toastSeq = 1;

export function toast(msg: string, kind: ToastKind = 'info') {
  pushToast?.({ id: toastSeq++, msg, kind });
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  useEffect(() => {
    pushToast = (t) => {
      setItems((cur) => [...cur.slice(-3), t]);
      setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== t.id)), 4200);
    };
    return () => { pushToast = null; };
  }, []);
  const colorFor: Record<ToastKind, string> = { info: 'var(--brand)', success: 'var(--green)', error: 'var(--red)' };
  const iconFor: Record<ToastKind, string> = { info: 'info', success: 'checkCircle', error: 'warn' };
  return (
    <div className="pointer-events-none fixed left-1/2 top-3 z-[90] flex w-full max-w-[420px] -translate-x-1/2 flex-col items-center gap-2 px-3">
      {items.map((t) => (
        <div key={t.id} className="animate-toast pointer-events-auto flex w-full items-center gap-2.5 rounded-[10px] border border-white/10 bg-[#111214] px-3.5 py-2.5 text-[14px] text-txt shadow-2xl">
          <Icon name={iconFor[t.kind]} size={17} className="shrink-0" />
          <span className="min-w-0 flex-1" style={{ color: colorFor[t.kind] === 'var(--brand)' ? undefined : colorFor[t.kind] }}>{t.msg}</span>
        </div>
      ))}
    </div>
  );
}

// ============================= Modal =============================
export function Modal({ open, onClose, children, title, subtitle, size = 'md', dismissable = true }: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  dismissable?: boolean;
}) {
  const mobile = useIsMobile();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && dismissable) onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose, dismissable]);
  if (!open) return null;
  const widths = { sm: 'max-w-[440px]', md: 'max-w-[600px]', lg: 'max-w-[900px]' };
  return (
    <div
      className={`modal-sheet fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-0 backdrop-blur-[2px] animate-fade md:p-4 ${mobile ? 'items-end' : ''}`}
      onMouseDown={(e) => { if (e.target === e.currentTarget && dismissable) onClose(); }}
    >
      <div className={`animate-pop md:animate-slide-up flex max-h-[88dvh] w-full ${widths[size]} flex-col overflow-hidden rounded-[12px] bg-modal shadow-2xl ${mobile ? 'animate-sheet max-h-[90dvh] rounded-b-none' : ''}`}>
        {(title || subtitle) && (
          <div className="relative px-4 pt-5 text-center sm:px-6">
            {typeof title === 'string' ? <h2 className="text-xl font-semibold text-txt-head">{title}</h2> : title}
            {subtitle && <div className="mt-1.5 text-[15px] text-txt-muted">{subtitle}</div>}
            {dismissable && mobile && (
              <button aria-label="Close" onClick={onClose} className="absolute right-3 top-4 rounded-full p-1.5 text-txt-muted hover:bg-hover hover:text-txt">
                <Icon name="x" size={18} />
              </button>
            )}
          </div>
        )}
        <div className="scroll-y min-h-0 flex-1">{children}</div>
      </div>
    </div>
  );
}

// ============================= Context menus =============================
interface MenuItem {
  label?: string;
  icon?: string;
  danger?: boolean;
  onClick?: () => void;
  separator?: boolean;
  disabled?: boolean;
  hint?: string;
}
interface CtxMenuState { x: number; y: number; items: MenuItem[]; }
const CtxMenuCtx = createContext<{
  open: (e: React.MouseEvent | { x: number; y: number }, items: MenuItem[]) => void;
  close: () => void;
}>({ open: () => {}, close: () => {} });
export const useContextMenu = () => useContext(CtxMenuCtx);

export function ContextMenuProvider({ children }: { children: React.ReactNode }) {
  const [menu, setMenu] = useState<CtxMenuState | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setMenu(null), []);
  const open = useCallback((e: React.MouseEvent | { x: number; y: number }, items: MenuItem[]) => {
    if ('preventDefault' in e) { e.preventDefault(); e.stopPropagation(); }
    const pos = 'clientX' in e ? { x: e.clientX, y: e.clientY } : e;
    setMenu({ x: pos.x, y: pos.y, items });
  }, []);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [menu, close]);
  // position clamping
  const style: React.CSSProperties = {};
  if (menu) {
    const el = ref.current;
    const w = el?.offsetWidth || 220, h = el?.offsetHeight || 200;
    style.left = Math.min(menu.x, window.innerWidth - w - 8);
    style.top = menu.y;
    if (menu.y + h > window.innerHeight - 8) style.top = Math.max(8, menu.y - h);
    if (menu.x + w > window.innerWidth - 8 && menu.x < 260) style.left = 8;
  }
  return (
    <CtxMenuCtx.Provider value={{ open, close }}>
      {children}
      {menu && (
        <div
          ref={ref}
          className="animate-pop fixed z-[70] min-w-[188px] max-w-[280px] rounded-[8px] border border-white/10 bg-[#111214] py-1.5 shadow-2xl no-select"
          style={style}
        >
          {menu.items.map((item, i) =>
            item.separator ? (
              <div key={i} className="my-1 border-t border-white/10" />
            ) : (
              <button
                key={i}
                disabled={item.disabled}
                onClick={() => { close(); item.onClick?.(); }}
                className={`flex w-full items-center justify-between gap-3 rounded-[4px] px-2.5 py-[8px] mx-1.5 text-left text-[14px] font-medium ${item.disabled ? 'text-txt-faint' : item.danger ? 'text-[#f23f43] hover:bg-[#f23f43] hover:text-white' : 'text-txt hover:bg-brand hover:text-white'}`}
                style={{ width: 'calc(100% - 12px)' }}
              >
                <span className="truncate">{item.label}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {item.hint && <span className="text-xs text-txt-faint">{item.hint}</span>}
                  {item.icon && <Icon name={item.icon} size={16} />}
                </span>
              </button>
            ),
          )}
        </div>
      )}
    </CtxMenuCtx.Provider>
  );
}

// ============================= Tooltip =============================
export function Tooltip({ label, side = 'top', children, className = '' }: { label: React.ReactNode; side?: 'top' | 'bottom' | 'right' | 'left'; children: React.ReactNode; className?: string }) {
  const [show, setShow] = useState(false);
  // touch devices never hover — render children without tooltip machinery
  if (isTouchDevice) return <div className={`relative flex ${className}`}>{children}</div>;
  const positions: Record<string, string> = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
    right: 'left-full top-1/2 -translate-y-1/2 ml-1.5',
    left: 'right-full top-1/2 -translate-y-1/2 mr-1.5',
  };
  return (
    <div className={`relative flex ${className}`} onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)}>
      {children}
      {show && (
        <div className={`animate-pop pointer-events-none absolute z-[80] max-w-[220px] rounded-[6px] bg-black px-2.5 py-1.5 text-center text-[14px] font-semibold text-white shadow-lg ${positions[side]}`}>
          {label}
        </div>
      )}
    </div>
  );
}

// ============================= misc =============================
export function Spinner({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin text-brand">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.25" />
      <path d="M12 2a10 10 0 0 1 10 10h-3a7 7 0 0 0-7-7V2Z" fill="currentColor" />
    </svg>
  );
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const yesterday = new Date(today.getTime() - 86400000).toDateString() === d.toDateString();
  const hm = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today at ${hm}`;
  if (yesterday) return `Yesterday at ${hm}`;
  return `${d.toLocaleDateString([], { month: 'numeric', day: 'numeric', year: 'numeric' })} ${hm}`;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString([], { month: 'long', day: 'numeric', year: 'numeric' });
}

export function Divider({ label, className = '' }: { label?: string; className?: string }) {
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="text-[13px] font-bold uppercase tracking-wide text-txt-muted">{label}</span>
      <div className="h-px flex-1 bg-white/10" />
    </div>
  );
}

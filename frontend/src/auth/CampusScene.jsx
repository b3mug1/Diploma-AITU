import React, { useEffect, useRef, useState } from 'react';
import { t } from '../i18n/i18n';
import { Icon } from '../ui/Icon';

function useTabbyGaze(paused) {
  const head = useRef(null);
  useEffect(() => {
    if (paused) return undefined;
    const node = head.current;
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let frame;
    const reset = () => {
      cancelAnimationFrame(frame);
      node.style.removeProperty('--look-x');
      node.style.removeProperty('--look-y');
      node.style.removeProperty('--head-turn');
    };
    const follow = ({ clientX, clientY, pointerType }) => {
      if (pointerType === 'touch' || motion?.matches) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        // The eye's rest position is fixed in the painting, independent of the current pose.
        const rect = node.ownerSVGElement.getBoundingClientRect();
        const dx = clientX - rect.left - rect.width * 530 / 1586;
        const dy = clientY - rect.top - rect.height * 164 / 992;
        // The cat is painted in profile, so it can only raise or lower its head towards the pointer.
        const angle = Math.atan2(dy, Math.max(dx, 140)) * 180 / Math.PI;
        node.style.setProperty('--look-x', Math.tanh(dx / 260));
        node.style.setProperty('--look-y', Math.tanh(dy / 200));
        node.style.setProperty('--head-turn', (angle < 0 ? 12 : 9) * Math.tanh(angle / 32));
      });
    };
    window.addEventListener('pointermove', follow);
    document.documentElement.addEventListener('pointerleave', reset);
    motion?.addEventListener('change', reset);
    return () => {
      window.removeEventListener('pointermove', follow);
      document.documentElement.removeEventListener('pointerleave', reset);
      motion?.removeEventListener('change', reset);
      reset();
    };
  }, [paused]);
  return head;
}

function TabbyFace() {
  return (
    <g>
      <defs>
        <image id="tabby-painting" href="/brand/campus-sunset.webp" width="1586" height="992" />
        <linearGradient id="ear-sky" x2=".6" y2="1">
          <stop stopColor="#7572bf" />
          <stop offset="1" stopColor="#8675ba" />
        </linearGradient>
        <clipPath id="far-ear">
          <path d="M467 157Q469 135 474 128Q479 126 490 145L489 148Q475 150 467 157Z" />
        </clipPath>
        <clipPath id="near-ear">
          <path d="M490 145L518 116Q522 115 522 130L525 130L520 146Q511 164 490 145Z" />
        </clipPath>
      </defs>
      {/* Clear only the sky behind the ears. The fur at each hinge overlaps the head. */}
      <path fill="url(#ear-sky)" d="M466 155Q469 134 474 127Q479 126 490 143Q476 146 466 155ZM493 143L517 116Q524 111 524 134L521 147Q508 141 493 143Z" />
      <g className="tabby-far-ear" clipPath="url(#far-ear)">
        <use href="#tabby-painting" />
      </g>
      <path fill="#ffebad" d="M491 144Q507 138 522 147L509 148Z" />
      <g className="tabby-near-ear" clipPath="url(#near-ear)">
        <use href="#tabby-painting" />
      </g>
      <path fill="#b25b29" d="M526 163L533 160L534 169Z" />
      <path fill="none" stroke="#55200f" strokeWidth="1.3" d="M526 163Q530 166 533.8 165" />
      <clipPath id="tabby-lid"><path d="M525 163Q529 159 533 160L534 168Q528 168 525 163Z" /></clipPath>
      <g className="tabby-eye" clipPath="url(#tabby-lid)">
        <rect x="525" y="159" width="9" height="9" fill="#381707" />
        <path fill="#ffca64" d="M526 163Q529 160.5 533 161L533.5 167Q529 167 526 163Z" />
        <g className="tabby-iris">
          <ellipse cx="530" cy="164" rx="1.75" ry="3.2" fill="#28160e" />
          <circle cx="530.6" cy="162.8" r=".85" fill="#fff9c7" />
        </g>
      </g>
    </g>
  );
}

function TabbyHead({ paused }) {
  const head = useTabbyGaze(paused);
  return (
    <g>
      <defs>
        <linearGradient id="sky-behind-head" x2="0" y2="1">
          <stop stopColor="#7374c3" />
          <stop offset=".55" stopColor="#8974b9" />
          <stop offset="1" stopColor="#a577ab" />
        </linearGradient>
        <filter id="feather-edge" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <linearGradient id="head-blend" x2="0" y2="1">
          <stop offset=".74" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id="moving-head" maskUnits="userSpaceOnUse" x="420" y="100" width="176" height="132">
          <path fill="url(#head-blend)" filter="url(#feather-edge)"
            d="M431 224L451 161L468 119L491 131L519 106L567 125L576 212L528 210L520 230Z" />
        </mask>
      </defs>
      {/* Keep the neck intact and leave space for the whiskers on both sides of a turn. */}
      <path fill="url(#sky-behind-head)" filter="url(#feather-edge)"
        d="M449 198L454 154L471 121L488 135L520 110L568 131L573 207L524 206L518 199L492 193Z" />
      <g className="tabby-head" ref={head}>
        <g mask="url(#moving-head)"><use href="#tabby-painting" /></g>
        <TabbyFace />
      </g>
    </g>
  );
}

// Each foreleg is drawn raised, in its own frame: the elbow at the origin, the paw straight up.
// It swings up from the painted resting paw and covers the eye of the lowered head.
const FOREARM = 'M-8.5 4C-9.2-18-8.4-40-6.5-63L6.5-63C8.2-40 9.2-18 8.5 4Z';

function Foreleg({ far = false }) {
  return (
    <g transform={far ? 'translate(511 242) rotate(28.9)' : 'translate(506 238) rotate(21.1)'}>
      <g className={far ? 'tabby-paw-right' : 'tabby-paw-left'}>
        {/* Fur from the cat's own flank, so the leg keeps the painting's brushwork. */}
        <g mask="url(#elbow-fade)">
          <g clipPath="url(#forearm-shape)">
            <use href="#tabby-painting" x="-452" y="-322" />
            <rect x="-10" y="-64" width="20" height="70" fill="url(#forearm-shade)" />
          </g>
        </g>
        <g transform="translate(0 -75)" filter="url(#paw-shadow)">
          <path fill="#f0bf86" d="M-7.5 9L-9.5 15L-5 12L-3.5 16L-.5 12.5L2.5 16L4 12.5L8.5 15L7 9Z" />
          <path fill="url(#paw-fur)" stroke="#b46f45" strokeWidth=".9"
            d="M-6.5 12C-12 7-13.5-3-10-9C-8.5-12.5-4.5-13.5-2.5-12C-1-15 4-15.5 5.5-12C8.5-12.5 11.5-9.5 11-6C14-2 12.5 7 6.5 12Z" />
          <path fill="none" stroke="#b8774e" strokeWidth=".8" strokeLinecap="round"
            d="M-2.5-12Q-3-9-2-6.5M5.5-12Q5-9 5.5-7M11-6Q9-5 8-3.5" />
          <path fill="none" stroke="#fffbe6" strokeWidth="1.2" strokeLinecap="round" opacity=".85"
            d="M-1.6-12.8C1-15 4.5-15 5.6-12.6C8.5-13 11.6-10 11.2-6.4" />
        </g>
      </g>
    </g>
  );
}

function TabbyPaws() {
  return (
    <g className="tabby-paws">
      <defs>
        <clipPath id="forearm-shape"><path d={FOREARM} /></clipPath>
        <linearGradient id="forearm-shade" gradientUnits="userSpaceOnUse" x1="-9" x2="9">
          <stop stopColor="#4a1a0a" stopOpacity=".55" />
          <stop offset=".45" stopColor="#4a1a0a" stopOpacity="0" />
          <stop offset=".78" stopColor="#ffd9a0" stopOpacity="0" />
          <stop offset="1" stopColor="#ffe9b8" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id="elbow-blend" gradientUnits="userSpaceOnUse" y1="4" y2="-14" x2="0">
          <stop stopColor="white" stopOpacity="0" /><stop offset="1" stopColor="white" />
        </linearGradient>
        <mask id="elbow-fade" maskUnits="userSpaceOnUse" x="-12" y="-68" width="24" height="76">
          <rect x="-12" y="-68" width="24" height="76" fill="url(#elbow-blend)" />
        </mask>
        <linearGradient id="paw-fur" x2="1" y2="-.25">
          <stop stopColor="#d99a6b" /><stop offset=".45" stopColor="#fbd6a5" /><stop offset="1" stopColor="#fff4d6" />
        </linearGradient>
        <filter id="paw-shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="-1" dy="1.5" stdDeviation="1.2" floodColor="#3a1406" floodOpacity=".35" />
        </filter>
        <clipPath id="resting-feet">
          <path d="M511 293Q500 318 495 337Q493 361 466 389L543 406L545 290Z" />
        </clipPath>
        <mask id="sky-blend" maskUnits="userSpaceOnUse" x="455" y="274" width="110" height="145">
          <path filter="url(#feather-edge)" fill="white" d="M495 296L518 311L531 408L457 405Z" />
        </mask>
        <clipPath id="cat-muzzle"><path d="M541 174Q549 172 558 182L555 198L536 207L532 197Z" /></clipPath>
      </defs>
      <g className="tabby-rest-cover" clipPath="url(#resting-feet)">
        <g mask="url(#sky-blend)"><use href="#tabby-painting" x="-49" y="-8" /></g>
        <path fill="#ffde99" d="M510 296Q495 334 491 348L489 345Q487 366 464 386Q493 363 496 337Z" />
        <path fill="#343064" d="M461 385L530 401L530 406L461 390Z" />
        <path stroke="#fff2bc" strokeWidth="2" d="M461 386L530 402" />
      </g>
      <Foreleg far />
      <g className="tabby-rest-cover" transform="rotate(7 488 200)" clipPath="url(#cat-muzzle)">
        <use href="#tabby-painting" />
      </g>
      <Foreleg />
    </g>
  );
}

// The joints share the illustration's coordinates. Each stripe covers the next pivot.
function Tabby({ paused }) {
  return (
    <svg className="campus-tabby" viewBox="0 0 1586 992" focusable="false">
      <TabbyHead paused={paused} />
      <TabbyPaws />
      <defs>
        <linearGradient id="tabby-root" x2="0" y2="1">
          <stop stopColor="#ffcc82" />
          <stop offset=".3" stopColor="#e09963" />
          <stop offset="1" stopColor="#844024" />
        </linearGradient>
        <linearGradient id="tabby-fur">
          <stop stopColor="#77351f" />
          <stop offset=".48" stopColor="#d58048" />
          <stop offset=".89" stopColor="#ffb45e" />
          <stop offset="1" stopColor="#fff5ad" />
        </linearGradient>
        <linearGradient id="tabby-tip" x2="1" y2=".4">
          <stop stopColor="#9b5943" />
          <stop offset=".62" stopColor="#edb58b" />
          <stop offset="1" stopColor="#ffe499" />
        </linearGradient>
        <filter id="tail-shadow" filterUnits="userSpaceOnUse" x="295" y="310" width="325" height="275">
          <feDropShadow dx="-9" dy="15" stdDeviation="3" floodColor="#170f32" floodOpacity=".64" />
        </filter>
      </defs>
      <g filter="url(#tail-shadow)">
        <path fill="url(#tabby-root)" d="M343 361Q347 344 366 343L362 341Q384 341 411 345L410 375Q374 364 343 361Z" />
        <path fill="#79351e" d="M361 363Q357 352 369 343L365 348L379 342Q369 355 375 366L370 360L371 365Z" />
        <path fill="#ffce7e" d="M342 361Q343 346 361 344L356 347L368 345Q350 349 342 361Z" />
        <g className="tail-joint tail-base">
          <path fill="url(#tabby-root)" d="M400 344Q449 344 472 371Q484 386 469 397Q456 405 442 394Q425 380 400 373Q390 362 400 344Z" />
          <path fill="#9b421e" d="M406 344L401 349L405 348Q398 358 404 373L405 370L409 376L422 380Q413 366 425 347L420 352L423 346Z" />
          <path fill="#81381d" d="M432 384Q426 364 443 353L436 363L445 358L441 373L444 369L446 390Z" />
          <path fill="#fff6b4" d="M391 343Q451 341 474 374L463 366L468 372Q447 352 421 349L428 351Z" />
          <path fill="#753117" opacity=".55" d="M401 351L413 348L406 352L415 352L403 355ZM425 366L438 367L429 369L437 372L426 370ZM399 365L415 367L407 368L413 371Z" />
          <path fill="#ffd89a" d="M410 347L399 345L400 348L389 347L403 351L402 349ZM440 355L427 351L430 354L425 354L440 358L435 355Z" />
          <g className="tail-joint tail-middle">
            <path fill="url(#tabby-fur)" d="M444 390Q441 379 451 373Q466 363 477 377Q498 400 497 435L460 436Q460 410 444 390Z" />
            <path fill="#9f411b" d="M446 393Q452 377 475 375L483 386L479 385L488 393Q468 388 453 406L453 401L450 403Z" />
            <path fill="#fff1a1" d="M466 367Q492 385 497 424L492 410L493 419Q488 388 466 367Z" />
            <path fill="#ffc070" d="M479 383L487 398L483 394L486 406L480 393L481 397ZM463 392L471 402L467 393L474 400L467 389Z" />
            <path fill="#913a1b" d="M449 389L457 405L456 398L461 404L457 393ZM459 392L464 401L463 394L467 397L463 390Z" />
            <g className="tail-joint tail-end">
              <path fill="url(#tabby-fur)" d="M459 421Q472 413 496 419Q504 453 479 489L447 467Q462 448 459 421Z" />
              <path fill="#a4441e" d="M459 422L463 424L467 418L470 421Q485 411 496 420L498 441L492 435L493 440Q481 431 466 440L467 436L459 442Z" />
              <path fill="#fff6ae" d="M494 415Q506 447 480 487L485 474L481 477Q498 448 494 415Z" />
              <path fill="#9a401b" d="M468 437L467 446L473 434L472 441L477 432ZM484 433L487 441L487 435L491 441L489 432Z" />
              <path fill="#ffbb6d" d="M479 438L477 430L475 437L473 433L471 446ZM491 428L495 435L493 430L495 432L495 426Z" />
              <g className="tail-joint tail-tip">
                <path fill="url(#tabby-tip)" d="M449 465Q464 459 483 481Q473 504 446 510L449 507Q429 511 431 495L429 498Q428 484 449 465Z" />
                <path fill="#a7471f" d="M455 453L462 457L461 454Q478 454 490 466L482 484L480 478L477 482Q469 471 452 473L455 470L441 474Q451 465 455 453Z" />
                <path fill="#ffd588" d="M482 478Q476 500 448 510L457 503L451 505L465 495L462 501Z" />
                <path fill="#84402b" d="M453 469L442 480L448 477L435 489L444 485L433 501L429 493L437 480Z" />
                <path fill="#ffcd99" d="M470 479L459 488L467 478L461 481L469 473L469 477L474 473ZM451 480L441 494L451 486L448 492L459 482L453 486Z" />
                <path fill="#ffd892" d="M477 475L471 487L477 482L469 496L479 487L476 492L483 483Z" />
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

export function CampusScene() {
  const [paused, setPaused] = useState(false);
  const label = paused ? t('Возобновить анимацию') : t('Приостановить анимацию');

  return (
    <div className="campus" data-paused={paused || undefined}>
      <div className="campus-art" aria-hidden="true">
        <div className="campus-clouds" />
        <Tabby paused={paused} />
      </div>
      <button className="campus-motion" type="button" title={label} aria-label={label}
        onClick={() => setPaused((value) => !value)}>
        <Icon name={paused ? 'play' : 'pause'} size={19} />
      </button>
    </div>
  );
}

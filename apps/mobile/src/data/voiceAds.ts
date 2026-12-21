import type { StoryLanguage } from './stories';

export type VoiceAdSlot = 'preroll' | 'midroll';

export type VoiceAdCopy = {
  label: string;
  heading: string;
  transcript: string;
};

const AD_COPY: Record<StoryLanguage, Record<VoiceAdSlot, VoiceAdCopy>> = {
  English: {
    preroll: {
      label: 'AD',
      heading: 'Voice advertisement',
      transcript:
        'This is a paid voice ad, not part of the story. biboystories stays free to listen. The episode begins after this message.',
    },
    midroll: {
      label: 'AD',
      heading: 'Voice ad break',
      transcript:
        'This is a voice ad break in the middle of the story. The episode continues after this message.',
    },
  },
  Tagalog: {
    preroll: {
      label: 'AD',
      heading: 'Patalastas na tinig',
      transcript:
        'Ito ay bayad na voice ad, hindi bahagi ng kuwento. Libre ang pakikinig sa biboystories. Magsisimula ang episode pagkatapos ng mensaheng ito.',
    },
    midroll: {
      label: 'AD',
      heading: 'Pahinga ng patalastas',
      transcript:
        'Ito ay voice ad break sa gitna ng kuwento. Magpapatuloy ang episode pagkatapos ng mensaheng ito.',
    },
  },
  Spanish: {
    preroll: {
      label: 'AD',
      heading: 'Anuncio de voz',
      transcript:
        'Este es un anuncio de voz pagado, no forma parte de la historia. El episodio empieza después de este mensaje.',
    },
    midroll: {
      label: 'AD',
      heading: 'Pausa publicitaria',
      transcript:
        'Esta es una pausa publicitaria de voz en medio de la historia. El episodio continúa después de este mensaje.',
    },
  },
  Korean: {
    preroll: {
      label: 'AD',
      heading: '음성 광고',
      transcript: '이것은 유료 음성 광고이며 이야기의 일부가 아닙니다. 이 메시지 뒤에 에피소드가 시작됩니다.',
    },
    midroll: {
      label: 'AD',
      heading: '중간 음성 광고',
      transcript: '이야기 중간의 음성 광고입니다. 이 메시지가 끝나면 에피소드가 이어집니다.',
    },
  },
  Japanese: {
    preroll: {
      label: 'AD',
      heading: '音声広告',
      transcript: 'これは有料の音声広告で、物語の一部ではありません。このメッセージのあとでエピソードが始まります。',
    },
    midroll: {
      label: 'AD',
      heading: '途中の音声広告',
      transcript: '物語の途中の音声広告です。このメッセージのあとでエピソードが続きます。',
    },
  },
  Indonesian: {
    preroll: {
      label: 'AD',
      heading: 'Iklan suara',
      transcript:
        'Ini adalah iklan suara berbayar, bukan bagian dari cerita. Episode akan dimulai setelah pesan ini.',
    },
    midroll: {
      label: 'AD',
      heading: 'Jeda iklan suara',
      transcript: 'Ini jeda iklan suara di tengah cerita. Episode akan berlanjut setelah pesan ini.',
    },
  },
  Chinese: {
    preroll: {
      label: 'AD',
      heading: '语音广告',
      transcript: '这是付费语音广告，不是故事的一部分。这条消息之后，本集才会开始。',
    },
    midroll: {
      label: 'AD',
      heading: '中插语音广告',
      transcript: '这是故事中间的语音广告。这条消息结束后，本集会继续。',
    },
  },
};

export function getVoiceAdCopy(language: StoryLanguage, slot: VoiceAdSlot): VoiceAdCopy {
  return AD_COPY[language][slot];
}

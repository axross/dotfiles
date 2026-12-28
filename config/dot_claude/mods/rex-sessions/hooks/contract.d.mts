export declare const HOSTS: string[]
export declare const LAUNCH_ID: RegExp
export declare const TEXT_CHARACTERS: number
export declare const REFERENCE_DIGITS: number
export declare const WAIT_MS: number
export declare const SANDBOX_META: string
export declare const NOTICE_MARKER: string
export declare const MESSAGE_ID: RegExp
export declare const CONVERSATION_ID: RegExp
export declare function defaultStateRoot(home: string, isWindows: boolean): string
export declare const PRESENCE: string
export declare const INBOX: string
export declare const MOVES: string
export declare const CLAIMED_SUFFIX: string
export declare const DROPPED_SUFFIX: string
export declare const POLL_MS: number
export declare const HEARTBEAT_MS: number
export declare const PRESENCE_STALE_MS: number
export declare const READ_ABOVE: string
export declare function isRelation(value: unknown): value is string
export declare function noticeText(id: string, relation: string): string

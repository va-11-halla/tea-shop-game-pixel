/**
 * 环心跑堂的状态机（纯逻辑，不依赖引擎，node --test 可直接跑）。
 *
 * 他做的事只有一件：**替你拿东西**。三种来源全部由玩家动作触发，
 * 规则本身一律不碰（收菜 / 出餐 / 投料的判定仍在 domain）：
 *
 * - `serve`：出餐口结算了一份 → 他跑到出餐口，把盘子接住，端着走回来。
 *   这是唯一会真的离开舞台的动作 —— 因为结算之后盘子确实已经从带上消失了，
 *   让他去接，画面才「有人干这事」。
 * - `collect` / `launch`：点台上成品、点料台投料 → 他原地朝那个方向做一个
 *   抛 / 递的手势。这两种东西是「瞬间上带」的，让他跑一趟反而像在追，
 *   所以只在舞台上给方向感。
 * - `followPointer`：拖动带上的东西时，他整个人就是你的手，抬着东西跟手指走。
 *
 * 动作不阻塞玩法（判定点下即生效），所以这个状态机是「表现层演员」，
 * 但它有真正的队列、走位、朝向、到位死区和出场顺序，不是一段贴图动画。
 */

export interface Vec2 {
    x: number;
    y: number;
}

export type PorterTaskKind = 'collect' | 'serve' | 'launch';

export interface PorterTask {
    kind: PorterTaskKind;
    /** 要走到哪里去。 */
    target: Vec2;
    /** 手上拿的东西（素材 id，交给表现层取图）。 */
    cargo?: string;
    /** 到了之后停顿多久（秒）。 */
    dwell?: number;
}

export type PorterPose = 'idle' | 'walk' | 'reach' | 'carry' | 'toss';

/** 走位速度：设计像素 / 秒。环心到出餐口 438px、到最远的台子 428px，都是 0.33 秒。 */
export const PORTER_SPEED = 1300;

/** 到这个距离就算到位，避免浮点误差导致的抖动。 */
const ARRIVE_EPSILON = 4;

/** 走一步动画对应的距离（设计像素）：走完这么多换一帧。 */
const STRIDE = 34;

/** 默认停顿。 */
const DEFAULT_DWELL: Readonly<Record<PorterTaskKind, number>> = {
    collect: 0.2,
    serve: 0.3,
    launch: 0.16,
};

/** 抛 / 递手势的时长。 */
const TOSS_SECONDS = 0.2;

type Mode = 'idle' | 'go' | 'act' | 'back' | 'follow';

export class Porter {
    readonly home: Vec2;

    x = 0;
    y = 0;
    /** 朝向：-1 朝左，1 朝右。 */
    facing: 1 | -1 = -1;
    pose: PorterPose = 'idle';
    /** 手上拿着什么（null = 空手）。 */
    cargo: string | null = null;

    private mode: Mode = 'idle';
    private queue: PorterTask[] = [];
    private task: PorterTask | null = null;
    private goal: Vec2 = { x: 0, y: 0 };
    private timer = 0;
    private tossTimer = 0;
    private elapsed = 0;
    private walkPhase = 0;

    constructor(home: Vec2) {
        this.home = { x: home.x, y: home.y };
        this.x = home.x;
        this.y = home.y;
    }

    /** 手上有没有活。 */
    get busy(): boolean {
        return this.mode !== 'idle' || this.tossTimer > 0;
    }

    /** 排队中的任务数（调试用）。 */
    get pending(): number {
        return this.queue.length;
    }

    /** 当前走位动画帧。 */
    get frame(): number {
        if (this.pose === 'idle') return Math.floor(this.elapsed * 1.6) % 2;
        if (this.pose === 'walk') return Math.floor(this.walkPhase) % 4;
        return 0;
    }

    /**
     * 派一个需要走位的任务（目前只有接出餐）。
     *
     * 手上没活时立刻出发；正在跑或正在摆姿势就排队 —— 一排最多留 3 个，
     * 再多就丢掉最老的，免得玩家连点之后他还得在原地表演十秒。
     */
    enqueue(task: PorterTask): void {
        if (this.mode === 'follow') return;
        const queued: PorterTask = { ...task, dwell: task.dwell ?? DEFAULT_DWELL[task.kind] };
        if (this.mode === 'idle' && this.queue.length === 0) {
            this.begin(queued);
            return;
        }
        this.queue.push(queued);
        if (this.queue.length > 3) this.queue.shift();
    }

    /**
     * 原地朝某个方向做一个手势（投料 / 收菜用）。
     * 手上正在跑任务时忽略，避免打断接盘。
     */
    gesture(target: Vec2, pose: PorterPose = 'toss'): void {
        if (this.mode !== 'idle') return;
        this.facing = target.x >= this.x ? 1 : -1;
        this.pose = pose;
        this.tossTimer = TOSS_SECONDS;
    }

    /** 拖拽开始：整个人跟着手指走，抬着那件东西。 */
    followPointer(x: number, y: number): void {
        this.mode = 'follow';
        this.task = null;
        this.queue.length = 0;
        this.tossTimer = 0;
        this.x = x;
        this.y = y;
        this.pose = 'carry';
    }

    /** 拖拽结束：走回舞台。 */
    endFollow(): void {
        if (this.mode !== 'follow') return;
        this.mode = 'back';
        this.cargo = null;
        this.pose = 'walk';
    }

    update(dt: number): void {
        if (!(dt > 0)) return;
        this.elapsed += dt;

        if (this.mode === 'follow') {
            this.pose = 'carry';
            return;
        }

        if (this.tossTimer > 0) this.tossTimer -= dt;

        switch (this.mode) {
            case 'idle': {
                const next = this.queue.shift();
                if (next) {
                    this.begin(next);
                    break;
                }
                if (this.tossTimer > 0) this.pose = 'toss';
                else {
                    this.pose = 'idle';
                    this.task = null;
                    this.cargo = null;
                }
                break;
            }
            case 'go':
                if (this.step(dt, this.goal, 'walk')) {
                    this.mode = 'act';
                    this.timer = this.task?.dwell ?? 0.2;
                    this.pose = this.task?.kind === 'serve' ? 'carry' : 'reach';
                }
                break;
            case 'act':
                this.timer -= dt;
                if (this.timer <= 0) {
                    // 接住的盘子要一直端回去；其它东西在这一刻就算交出去了
                    if (this.task?.kind !== 'serve') this.cargo = null;
                    this.mode = 'back';
                }
                break;
            case 'back': {
                const holding = this.task?.kind === 'serve' && this.cargo !== null;
                if (this.step(dt, this.home, holding ? 'carry' : 'walk')) {
                    this.mode = 'idle';
                    this.queue.length = 0;
                    if (holding) {
                        this.cargo = null;
                        this.pose = 'toss';
                        this.tossTimer = TOSS_SECONDS;
                    } else {
                        this.pose = 'idle';
                    }
                    this.task = null;
                }
                break;
            }
        }
    }

    private begin(task: PorterTask): void {
        this.task = task;
        this.goal = { x: task.target.x, y: task.target.y };
        this.cargo = task.cargo ?? null;
        this.mode = 'go';
        this.pose = 'walk';
        const dx = this.goal.x - this.x;
        if (Math.abs(dx) > 2) this.facing = dx > 0 ? 1 : -1;
    }

    /** 朝目标走一步；到位返回 true。 */
    private step(dt: number, goal: Vec2, pose: PorterPose): boolean {
        const dx = goal.x - this.x;
        const dy = goal.y - this.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= ARRIVE_EPSILON) {
            this.x = goal.x;
            this.y = goal.y;
            return true;
        }
        if (Math.abs(dx) > 2) this.facing = dx > 0 ? 1 : -1;
        this.pose = pose;
        const travel = Math.min(dist, PORTER_SPEED * dt);
        this.x += (dx / dist) * travel;
        this.y += (dy / dist) * travel;
        this.walkPhase += travel / STRIDE;
        return travel >= dist;
    }
}

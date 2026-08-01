import { BadRequestException } from '@nestjs/common';

export interface TransitionConfig<TState extends string, TContext> {
  from: TState | TState[];
  to: TState;
  guard?: (context: TContext) => boolean | Promise<boolean>;
  onTransition?: (context: TContext) => void | Promise<void>;
}

export interface StateMachineConfig<TState extends string, TContext> {
  name: string;
  initialState: TState;
  transitions: TransitionConfig<TState, TContext>[];
}

export class StateMachine<TState extends string, TContext> {
  public readonly name: string;
  private readonly transitions: TransitionConfig<TState, TContext>[];

  constructor(config: StateMachineConfig<TState, TContext>) {
    this.name = config.name;
    this.transitions = config.transitions;
  }

  /**
   * Evaluates if a transition from currentState to targetState is valid.
   * If it is valid, executes the guard conditions.
   * Throws an exception if the transition is invalid.
   */
  async transition(
    currentState: TState,
    targetState: TState,
    context: TContext,
  ): Promise<boolean> {
    const validTransition = this.transitions.find((t) => {
      if (Array.isArray(t.from)) {
        return t.from.includes(currentState) && t.to === targetState;
      }
      return t.from === currentState && t.to === targetState;
    });

    if (!validTransition) {
      throw new BadRequestException(
        `Invalid state transition for ${this.name}: Cannot move from '${currentState}' to '${targetState}'`,
      );
    }

    if (validTransition.guard) {
      const isAllowed = await validTransition.guard(context);
      if (!isAllowed) {
        throw new BadRequestException(
          `Transition guard failed for ${this.name}: Cannot move from '${currentState}' to '${targetState}'`,
        );
      }
    }

    if (validTransition.onTransition) {
      await validTransition.onTransition(context);
    }

    return true;
  }
}

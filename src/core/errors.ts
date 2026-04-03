export class WhylogError extends Error {
  constructor(
    message: string,
    readonly exitCode = 1,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class InputError extends WhylogError {
  constructor(message: string) {
    super(message, 2);
  }
}

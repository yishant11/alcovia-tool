export class ToolError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ToolError';
    this.code = code;
  }
}

export const fail = (code, message) => {
  throw new ToolError(code, message);
};

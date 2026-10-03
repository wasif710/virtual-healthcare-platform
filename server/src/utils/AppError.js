// Expected errors that can safely be explained to the user.
export class AppError extends Error {
  constructor(message, statusCode) {
    super(message);

    this.name = 'AppError';
    this.status = statusCode;
    this.isOperational = true;
  }
}
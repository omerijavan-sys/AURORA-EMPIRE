import type { Segment } from "../src/lib/transcript.ts";

/** A short lecture with definitions, cue phrases and a closing to-do list. */
export const LECTURE: Segment[] = [
  { start: 0, end: 6.2, text: " Okay, so today we're going to talk about neural networks and how they learn." },
  { start: 6.2, end: 13.5, text: " A neural network is a model made of layers of simple units called neurons that pass signals forward." },
  { start: 13.5, end: 20.1, text: " Each neuron computes a weighted sum of its inputs and applies an activation function." },
  { start: 20.1, end: 27.8, text: " An activation function is a nonlinear function like ReLU or sigmoid that lets the network model complex patterns." },
  { start: 27.8, end: 35.0, text: " Backpropagation refers to the algorithm that computes the gradient of the loss with respect to every weight." },
  { start: 35.0, end: 42.4, text: " The important thing to remember is that gradient descent uses those gradients to update the weights step by step." },
  { start: 42.4, end: 49.9, text: " The learning rate controls how big each step is, and if it is too large the training will diverge." },
  { start: 49.9, end: 56.0, text: " Overfitting is when the network memorizes the training data instead of learning patterns that generalize." },
  { start: 56.0, end: 62.5, text: " We can reduce overfitting with regularization, dropout, and by collecting more training data." },
  { start: 62.5, end: 69.0, text: " In summary, neural networks learn by adjusting weights with gradient descent and backpropagation." },
  { start: 69.0, end: 75.5, text: " For next week, you need to read chapter four and submit the problem set by Friday." },
  { start: 75.5, end: 80.0, text: " Sarah will send out the lab instructions tomorrow." },
  { start: 80.0, end: 84.0, text: " Don't forget to install Python before the lab session." },
];

export const MEETING: Segment[] = [
  { start: 0, end: 5, text: " Thanks everyone for joining the launch sync." },
  { start: 5, end: 11, text: " The beta has two hundred users and the main complaint is slow onboarding." },
  { start: 11, end: 16, text: " Mike will update the onboarding flow by next Tuesday." },
  { start: 16, end: 21, text: " We should also schedule a call with the design team." },
  { start: 21, end: 26, text: " Can someone check the analytics dashboard?" },
  { start: 26, end: 31, text: " Let's ship the pricing page before the end of the month." },
];

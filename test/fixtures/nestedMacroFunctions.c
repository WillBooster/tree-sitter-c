#define SECTION(...)
#define TYPE(...) __VA_ARGS__
#define MARK
int outer(void) {
  int SECTION((int[]){1}) annotated(void) { return 0; }
  TYPE(int) typed(void) { return 1; }
  TYPE(struct { int member; } *) braced(void) { return 0; }
  MARK TYPE(struct { int member; } *) marked(void) { return 0; }
  return annotated() + typed();
}
int following(void) { return 0; }

// A small native program for the sandbox tests, compiled when they run. Its first argument is a plain word, as
// an extension's commands have it; the rest are steps, each a word and what it needs. A step that tries
// something prints one line: "ok", with what it got, or why it did not work.
#include <arpa/inet.h>
#include <dirent.h>
#include <dlfcn.h>
#include <errno.h>
#include <fcntl.h>
#include <servers/bootstrap.h>
#include <spawn.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/clonefile.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/sysctl.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <unistd.h>
#include <xpc/xpc.h>

extern char **environ;

// Arguments are single lines, so "|" stands for a line break.
static void print(FILE *to, const char *text) {
  for (; *text; text++) fputc(*text == '|' ? '\n' : *text, to);
}

static void done(long result) {
  if (result >= 0) puts("ok");
  else puts(errno == EPERM ? "not permitted" : strerror(errno));
}

static void readFile(const char *path) {
  char text[128] = "";
  int file = open(path, O_RDONLY);
  if (file < 0 || read(file, text, sizeof text - 1) < 0) return done(-1);
  printf("ok %s\n", text);
}

static void writeFile(const char *path, const char *text) {
  int file = open(path, O_WRONLY | O_CREAT | O_TRUNC, 0600);
  done(file < 0 ? -1 : write(file, text, strlen(text)));
}

static void names(const char *path) {
  DIR *folder = opendir(path);
  if (!folder) return done(-1);
  printf("ok");
  for (struct dirent *entry; (entry = readdir(folder));) if (strcmp(entry->d_name, ".") && strcmp(entry->d_name, "..")) printf(" %s", entry->d_name);
  puts("");
}

static void spawned(char *path) {
  char *argv[] = { path, NULL };
  pid_t child;
  errno = posix_spawn(&child, path, NULL, NULL, argv, environ);
  if (!errno) waitpid(child, NULL, 0);
  done(errno ? -1 : 0);
}

static int dial(const char *address, int port) {
  struct sockaddr_in to = { .sin_family = AF_INET, .sin_port = htons(port) };
  int s = socket(AF_INET, SOCK_STREAM, 0);
  inet_pton(AF_INET, address, &to.sin_addr);
  return connect(s, (struct sockaddr *)&to, sizeof to) < 0 ? -1 : s;
}

static void dialUnix(const char *path) {
  struct sockaddr_un to = { .sun_family = AF_UNIX };
  strlcpy(to.sun_path, path, sizeof to.sun_path);
  done(connect(socket(AF_UNIX, SOCK_STREAM, 0), (struct sockaddr *)&to, sizeof to));
}

// The arguments and environment of another process, as `ps` reads them.
static void processInfo(int pid) {
  static char text[1 << 20];
  size_t size = sizeof text;
  int name[] = { CTL_KERN, KERN_PROCARGS2, pid };
  done(sysctl(name, 3, text, &size, NULL, 0));
}

static void processList(void) {
  size_t size = 0;
  int name[] = { CTL_KERN, KERN_PROC, KERN_PROC_ALL };
  done(sysctl(name, 3, NULL, &size, NULL, 0));
}

// A service of the system by its name. The sandbox refuses one before anybody looks whether it exists.
static void lookUp(const char *name) {
  mach_port_t port;
  kern_return_t result = bootstrap_look_up(bootstrap_port, name, &port);
  puts(result == BOOTSTRAP_NOT_PRIVILEGED ? "not permitted" : result ? "unknown" : "ok");
}

// Asks the time stamp service of the Security framework to send a request to `url`. Like every service that
// comes with a framework, it is a process of its own and not in the sandbox of whoever asks. A program that
// opens encrypted connections has this framework loaded anyway.
static void stamp(const char *url) {
  if (!dlopen("/System/Library/Frameworks/Security.framework/Security", RTLD_NOW)) { puts("no framework"); return; }
  xpc_connection_t service = xpc_connection_create("com.apple.security.XPCTimeStampingService", NULL);
  xpc_connection_set_event_handler(service, ^(xpc_object_t event) { (void)event; });
  xpc_connection_resume(service);
  xpc_object_t message = xpc_dictionary_create(NULL, NULL, 0);
  xpc_dictionary_set_string(message, "operation", "TimeStampRequest");
  xpc_dictionary_set_string(message, "ServerURL", url);
  xpc_dictionary_set_data(message, "TimeStampRequest", "sample", 6);
  // Out of reach is an answer of its own. Anything else means that the service was there.
  puts(xpc_connection_send_message_with_reply_sync(service, message) == XPC_ERROR_CONNECTION_INVALID ? "no service" : "reached");
}

// One request through the proxy of the environment, with the name and password in its address.
static void ask(const char *method, const char *target) {
  const char *set = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const char *proxy = getenv(strcmp(method, "CONNECT") ? "HTTP_PROXY" : "HTTPS_PROXY");
  char login[200], host[40], key[300] = "", text[4096] = "";
  int port, s, n, size = 0;
  if (!proxy) { puts("no proxy"); return; }
  if (sscanf(proxy, "http://%199[^@]@%39[^:]:%d", login, host, &port) != 3) { puts("bad proxy"); return; }
  for (int i = 0, o = 0, length = strlen(login); i < length; i += 3) {
    unsigned v = (unsigned char)login[i] << 16 | (i + 1 < length ? (unsigned char)login[i + 1] << 8 : 0) | (i + 2 < length ? (unsigned char)login[i + 2] : 0);
    key[o++] = set[v >> 18];
    key[o++] = set[v >> 12 & 63];
    key[o++] = i + 1 < length ? set[v >> 6 & 63] : '=';
    key[o++] = i + 2 < length ? set[v & 63] : '=';
  }
  if ((s = dial(host, port)) < 0) return done(-1);
  dprintf(s, "%s %s HTTP/1.1\r\nHost: made-up.example.test\r\nProxy-Authorization: Basic %s\r\nConnection: close\r\n\r\n", method, target, key);
  while (size < (int)sizeof text - 1 && (n = read(s, text + size, sizeof text - 1 - size)) > 0) size += n;
  close(s);
  char *body = strstr(text, "\r\n\r\n");
  printf("%.3s %s\n", size > 12 ? text + 9 : "---", body ? body + 4 : "");
}

int main(int argc, char **argv) {
  setvbuf(stdout, NULL, _IONBF, 0);
  // As the connected CLI it only has to take its time over its help: until the test puts a file `….go` next to it.
  if (argc > 1 && !strcmp(argv[argc - 1], "--help")) {
    char go[1100];
    struct stat there;
    snprintf(go, sizeof go, "%s.go", argv[0]);
    for (int i = 0; i < 1000 && stat(go, &there); i++) usleep(20000);
    return 0;
  }
  for (int i = 2; i < argc; i++) {
    const char *step = argv[i];
    #define NEXT argv[i + 1 < argc ? ++i : i]
    if (!strcmp(step, "say")) print(stdout, NEXT);
    else if (!strcmp(step, "err")) print(stderr, NEXT);
    else if (!strcmp(step, "exit")) return atoi(NEXT);
    else if (!strcmp(step, "crash")) abort();
    else if (!strcmp(step, "sleep")) usleep(1000 * atoi(NEXT));
    else if (!strcmp(step, "pid")) { char text[20]; snprintf(text, sizeof text, "%d", getpid()); writeFile(NEXT, text); }
    else if (!strcmp(step, "flood")) { FILE *to = strcmp(NEXT, "err") ? stdout : stderr; setvbuf(to, NULL, _IOFBF, 65536); for (long n = atol(NEXT); n > 0; n--) putc('x', to); fflush(to); }
    else if (!strcmp(step, "args")) { while (++i < argc) printf("[%s]", argv[i]); puts(""); }
    else if (!strcmp(step, "env")) for (char **e = environ; *e; e++) puts(*e);
    else if (!strcmp(step, "read")) readFile(NEXT);
    else if (!strcmp(step, "write")) writeFile(NEXT, "written");
    else if (!strcmp(step, "names")) names(NEXT);
    else if (!strcmp(step, "mkdir")) done(mkdir(NEXT, 0700));
    else if (!strcmp(step, "remove")) done(remove(NEXT));
    else if (!strcmp(step, "rename")) { const char *from = NEXT, *to = NEXT; done(rename(from, to)); }
    else if (!strcmp(step, "symlink")) { const char *from = NEXT, *to = NEXT; done(symlink(from, to)); }
    else if (!strcmp(step, "link")) { const char *from = NEXT, *to = NEXT; done(link(from, to)); }
    else if (!strcmp(step, "clone")) { const char *from = NEXT, *to = NEXT; done(clonefile(from, to, 0)); }
    else if (!strcmp(step, "fork")) { pid_t child = fork(); if (!child) _exit(0); done(child); }
    else if (!strcmp(step, "spawn")) spawned(NEXT);
    else if (!strcmp(step, "exec")) { char *path = NEXT; done(execl(path, path, NULL)); }
    else if (!strcmp(step, "dial")) { const char *address = NEXT; done(dial(address, atoi(NEXT))); }
    else if (!strcmp(step, "unix")) dialUnix(NEXT);
    else if (!strcmp(step, "process")) processInfo(atoi(NEXT));
    else if (!strcmp(step, "processes")) processList();
    else if (!strcmp(step, "service")) lookUp(NEXT);
    else if (!strcmp(step, "stamp")) stamp(NEXT);
    else if (!strcmp(step, "ask")) { const char *method = NEXT; ask(method, NEXT); }
    else printf("unknown step %s\n", step);
  }
  return 0;
}

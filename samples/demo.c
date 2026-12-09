#include <stdio.h>
#include <stdint.h>

#define MAX_POINTS 128

typedef struct {
    float x;
    float y;
    float z;
} Point3D;

static Point3D points[MAX_POINTS];
static int point_count = 0;

int add_point(float x, float y, float z) {
    if (point_count >= MAX_POINTS) {
        return -1;
    }
    points[point_count].x = x;
    points[point_count].y = y;
    points[point_count].z = z;
    point_count++;
    return 0;
}

float distance_between(const Point3D *a, const Point3D *b) {
    float dx = a->x - b->x;
    float dy = a->y - b->y;
    float dz = a->z - b->z;
    return sqrtf(dx * dx + dy * dy + dz * dz);
}

int main(void) {
    add_point(0.0f, 0.0f, 0.0f);
    add_point(10.0f, 20.0f, 30.0f);
    printf("count = %d\n", point_count);
    printf("distance = %.3f\n", distance_between(&points[0], &points[1]));
    return 0;
}

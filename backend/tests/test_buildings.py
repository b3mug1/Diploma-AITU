import pytest

API = "/api/v1"
TYPE = "small_single_key"


def locker(number, **extra):
    return {
        "locker_number": number,
        "block": "Main building",
        "floor": 7,
        "locker_type": TYPE,
    } | extra


def test_any_building_and_floor_can_be_registered(client, admin):
    created = client.post(API + "/lockers", headers=admin, json=locker("M-1", block=" Library "))
    assert created.status_code == 201, created.text
    assert created.json()["block"] == "Library"
    assert created.json()["floor"] == 7
    basement = client.post(API + "/lockers", headers=admin, json=locker("M-2", floor=-1))
    assert basement.status_code == 201, basement.text


@pytest.mark.parametrize(
    "change", [{"block": ""}, {"block": "x" * 65}, {"floor": -6}, {"floor": 101}]
)
def test_building_name_and_floor_are_bounded(client, admin, change):
    response = client.post(API + "/lockers", headers=admin, json=locker("M-3", **change))
    assert response.status_code == 422, response.text

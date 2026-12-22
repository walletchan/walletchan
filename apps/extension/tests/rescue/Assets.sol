// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract Receiver {
    receive() external payable {}
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }
}

// Same test runtime installed at independent addresses for each token standard.
contract Assets {
    mapping(address => uint256) private balances;
    mapping(uint256 => address) public ownerOf;
    mapping(address => mapping(uint256 => uint256)) private editions;
    function mint(address source) external {
        balances[source] = 2;
        ownerOf[1] = source;
        ownerOf[2] = source;
        editions[source][7] = 4;
    }
    function balanceOf(address who) external view returns (uint256) { return balances[who]; }
    function balanceOf(address who, uint256 id) external view returns (uint256) { return editions[who][id]; }
    function transfer(address target, uint256 amount) external returns (bool) {
        if (amount != 2) return false;
        balances[msg.sender] -= amount;
        balances[target] += amount;
        return true;
    }
    function safeTransferFrom(address source, address target, uint256 id) external {
        require(msg.sender == source && ownerOf[id] == source);
        ownerOf[id] = target;
        balances[source]--;
        balances[target]++;
        if (target.code.length != 0) {
            require(Receiver(payable(target)).onERC721Received(msg.sender, source, id, "") == 0x150b7a02);
        }
    }
    function safeTransferFrom(address source, address target, uint256 id, uint256 amount, bytes memory) external {
        require(msg.sender == source);
        editions[source][id] -= amount;
        editions[target][id] += amount;
        if (target.code.length != 0) {
            require(Receiver(payable(target)).onERC1155Received(msg.sender, source, id, amount, "") == 0xf23a6e61);
        }
    }
}
